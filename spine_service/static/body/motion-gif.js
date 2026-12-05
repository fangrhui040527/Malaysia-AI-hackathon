// Hi3D supplies three independently posed meshes. Only light, frame and
// photograph them here. There is no rig, pose correction or interpolation.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GIFEncoder, quantize, applyPalette } from "https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js";
import { release } from "./skeleton3d.js";
import { drawPoints } from "./motion-clip.js";

export async function motionGif(poses, urls, focus, signal) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const scene = new T.Scene();
  scene.background = new T.Color(0x101c30);
  scene.overrideMaterial = new T.MeshStandardMaterial({color:0xe9dcc7,roughness:.72});
  scene.add(new T.HemisphereLight(0xfff8e6,0x899db9,1.5));
  for (const [x,y,z,color,power] of [[-3,4,5,0xfff4de,2.1],[3,1,-2,0x8bdeff,2.6]]) {
    const light = new T.DirectionalLight(color,power);
    light.position.set(x,y,z);
    scene.add(light);
  }
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 736;
  const ctx = canvas.getContext("2d",{willReadFrequently:true});
  const renderer = new T.WebGLRenderer({antialias:true});
  const gif = GIFEncoder(), stills = [];
  try {
    renderer.setSize(640,640,false);
    for (let i=0;i<3;i++) {
      signal.throwIfAborted();
      const r = await fetch(urls[i],{signal,referrerPolicy:"no-referrer"});
      if (!r.ok) throw new Error("Hi3D model download failed.");
      const {scene:model} = await loader.parseAsync(await r.arrayBuffer(),"");
      scene.add(model);
      model.traverse(node => {
        if (node.isMesh && !node.geometry.attributes.normal) node.geometry.computeVertexNormals();
      });
      const box = new T.Box3().setFromObject(model);
      const size = box.getSize(new T.Vector3());
      const half = .55*Math.max(size.x,size.y);
      const camera = new T.OrthographicCamera(-half,half,half,-half,.01,100);
      box.getCenter(camera.position);
      camera.position.z += size.z+3;
      renderer.render(scene,camera);
      ctx.fillStyle = "#18253a";
      ctx.fillRect(0,0,960,736);
      ctx.setTransform(-1,0,0,1,640,48);
      ctx.drawImage(renderer.domElement,0,0);
      ctx.setTransform(1,0,0,1,640,48);
      drawPoints(ctx,poses,i,320,640,focus);
      ctx.resetTransform();
      ctx.fillStyle = "#f4f6fa";
      ctx.textAlign = "center";
      ctx.font = "bold 22px system-ui";
      ctx.fillText("Hi3D interpretation",320,31);
      ctx.fillText("Tracked camera points",800,31);
      ctx.font = "20px system-ui";
      ctx.fillText(`CueLab tracking test   ·   Pose ${i+1} of 3   ·   ${(poses[i].t/1000).toFixed(1)} s into capture`,480,718);
      stills.push(canvas.toDataURL("image/jpeg",.96));
      const rgba = ctx.getImageData(0,0,960,736).data, palette = quantize(rgba,256);
      gif.writeFrame(applyPalette(rgba,palette),960,736,{palette,delay:1000});
      release(model);
      scene.remove(model);
    }
    gif.finish();
    return {blob:new Blob([gif.bytes()],{type:"image/gif"}),stills};
  } finally {
    release(scene);
    scene.overrideMaterial.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
