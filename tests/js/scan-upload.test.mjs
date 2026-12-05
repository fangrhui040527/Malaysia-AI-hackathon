import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeScanUpload, openUploadSocket } from '../../spine_service/static/scan/upload-video.js';
import { playbackGate } from '../../spine_service/static/body/upload-media.js';

class Socket {
  readyState=1; sent=[];
  constructor() { queueMicrotask(()=>this.onopen()); }
  send(raw) { this.sent.push({body:JSON.parse(raw),at:performance.now()}); }
  reply(body) { this.onmessage({data:JSON.stringify(body)}); }
  close() { this.readyState=3;this.onclose?.(); }
}
test('upload inference serializes requests, correlates replies and limits actual send rate',async()=>{
  const controller=new AbortController(),socket=new Socket();
  const connection=await openUploadSocket(controller.signal,()=>socket);
  const request={session_id:'upload-one',step:'front_stance',timestamp_ms:1,image_b64:'test'};
  const first=connection.infer(request);
  await new Promise(r=>setTimeout(r,5));
  socket.reply({...request,session_id:'old',quality:{ok:true}});
  await assert.rejects(connection.infer({...request,timestamp_ms:2}),/pending/);
  socket.reply({...request,quality:{ok:true}});
  assert.equal((await first).timestamp_ms,1);
  const second=connection.infer({...request,timestamp_ms:2});
  await new Promise(r=>setTimeout(r,80));
  assert.ok(socket.sent[1].at-socket.sent[0].at>=65);
  socket.reply({...request,timestamp_ms:2,quality:{ok:true}});await second;
  connection.close();assert.equal(socket.readyState,3);
});
test('cancel closes the upload-owned socket and rejects pending inference',async()=>{
  const controller=new AbortController(),socket=new Socket();
  const connection=await openUploadSocket(controller.signal,()=>socket);
  const pending=connection.infer({session_id:'run',step:'walking',timestamp_ms:2});
  controller.abort();await assert.rejects(pending,{name:'AbortError'});
  assert.equal(socket.readyState,3);connection.close();
});
test('a missing-action retake keeps the session and combines prior derived frames', async t => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  let trackerClosed = 0, socketClosed = 0;
  const tracker = { detectForVideo: () => ({ landmarks: [[]] }), close: () => trackerClosed++ };
  const priorFrame = { session_id: 'same-scan', step: 'front_stance' };
  const previous = {
    session: 'same-scan', frames: [priorFrame],
    missing: [{ id: 'side_bend_left', title: 'Bend to your left', completed: 0, required: 2 }],
  };
  const result = await analyzeScanUpload({
    source: { video: { duration: .2, videoWidth: 640, videoHeight: 480 }, seek: async () => {} },
    gate: playbackGate(), signal: new AbortController().signal, previous,
    loadTracker: async () => tracker, connect: async () => ({ close: () => socketClosed++ }),
    progress() {},
  });
  assert.equal(result.session, 'same-scan');
  assert.deepEqual(result.frames, [priorFrame]);
  assert.deepEqual(result.missing.map(item => item.id), ['side_bend_left']);
  assert.equal(trackerClosed, 1);
  assert.equal(socketClosed, 1);
});
