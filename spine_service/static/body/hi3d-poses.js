// Test-only. The countdown authorizes a fixed price for this capture.
// Only generic bone descriptions and rounded directions go to Hi3D.
import { drawPoints, initialFocus, keyPoses, poseDescription } from "./motion-clip.js";

export const gifCost = 45;

export function stageCost(quotes, images, now = Date.now(), count = 3) {
  const price = images ? 10 : 5;
  const total = count * price;
  if (quotes.length !== count || new Set(quotes.map(q => q.quote_id)).size !== count ||
      quotes.some(q => !q.quote_id || q.can_submit !== true || q.estimated_points !== price ||
        !(q.available_points >= total) || !(Date.parse(q.expires_at) > now))) {
    throw new Error(`Hi3D needs a current quote of ${price} credits per pose and sufficient balance.`);
  }
  return total;
}

const $ = id => document.getElementById(id);
function https(value) {
  if (new URL(value).protocol !== "https:") throw new Error("Invalid Hi3D output URL.");
  return value;
}

async function call(name,args = {},signal) {
  signal?.throwIfAborted();
  const r = await fetch("/hi3d/call",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({name,arguments:args}),signal});
  const j = await r.json();
  signal?.throwIfAborted();
  const data = j.structuredContent;
  if (!r.ok || j.isError || !data || data.code) {
    throw new Error(data?.message || j.detail || "Hi3D could not complete the request.");
  }
  return data;
}

export async function checkBudget() {
  const {remaining} = await call("cuelab_pose_budget");
  if (!Number.isInteger(remaining)) throw new Error("Couldn’t verify the Hi3D test budget.");
  return remaining;
}

export async function generateSkeletons(poses, request, progress, record) {
  const upperOnly = !poses.some(f => [25,26,27,28].some(id => f.points[id]));
  const prompts = poses.map(p => poseDescription(p,upperOnly));
  if (poses.length !== 3 || prompts.some(p => !p)) throw new Error("Too few connected joints to describe three poses.");
  const images = [], models = [], submitted = new Set();
  async function batch(ids, image, reference) {
    const quotes = [];
    for (const i of ids) {
      const source = image ? reference : images[i].task_id;
      const source_images = source ? [{task_id:source,image_index:0}] : undefined;
      quotes.push(image
        ? await request("quote_image_generation",{
          prompt:prompts[i],aspect_ratio:upperOnly ? "4:3" : "1:1",model_name:"GPT Image 2",
          operation:source ? "edit" : "text_to_image",source_images,
        })
        : await request("quote_generation",{
          prompt:"Preserve this skeleton's exact pose and orientation. Distinct solid bones, open gaps between the ribs, no base.",
          model_type:"flash",generation_type:"model_only",license:"private",version:"v3.0",source_images,
        }));
    }
    stageCost(quotes,image,Date.now(),ids.length);
    if (!submitted.size) {
      if (quotes[0].available_points < gifCost) throw new Error("Insufficient Hi3D balance for a complete GIF.");
      const {reserved} = await request("cuelab_reserve_pose_gif");
      if (reserved !== gifCost) throw new Error("Couldn’t reserve the test budget.");
    }
    const tasks = [];
    for (const [j,q] of quotes.entries()) {
      if (submitted.has(q.quote_id) || !(Date.parse(q.expires_at) > Date.now())) throw new Error("Duplicate or expired Hi3D quote.");
      submitted.add(q.quote_id);
      const task = image ? await request("create_image_generation",{quote_id:q.quote_id})
        : await request("create_generation",{quote_id:q.quote_id,confirmed:true});
      if (!task.task_id) throw new Error("Hi3D did not return a task ID.");
      tasks.push(task);
      record(ids[j],task,image);
    }
    for (const [j,task] of tasks.entries()) {
      let result = task;
      while (result.status !== "succeeded") {
        if (!["running","queued","pending"].includes(result.status)) throw new Error("Hi3D generation stopped.");
        await new Promise(resolve => setTimeout(resolve,1000*Math.max(1,result.next_poll_after || 10)));
        result = await request("get_task",{task_id:task.task_id});
      }
      (image ? images : models)[ids[j]] = result;
      record(ids[j],result,image);
    }
  }

  // Match the anatomy in both edits to the middle pose. All three meshes
  // are new, and the GIF always uses capture order, never submission order.
  progress("Creating the first skeleton in Hi3D. Keep this tab open.");
  await batch([1],true);
  progress("Generating the other two skeleton poses…");
  await batch([0,2],true,images[1].task_id);
  progress("Building three private 3D models…");
  await batch([0,1,2],false);
  return models;
}

// Keep the last finished GIF available for another check in this tab.
let latest;
function showSkeleton({gif,stills,models,label}, earlier) {
  const img = $("motionGif"), play = $("motionPlay"), scrub = $("motionFrame");
  $("skeletonTitle").textContent = earlier
    ? `Hi3D skeleton · Earlier recording · ${label}` : "Hi3D skeleton · This recording";
  $("modelLinks").replaceChildren("Inspect in Hi3D", ...models.map((href,i) =>
    Object.assign(document.createElement("a"),{href:https(href),target:"_blank",
      rel:"noreferrer",textContent:`Pose ${i+1}`})));
  $("motionDownload").href = gif;
  scrub.value = 0;
  function playback(playing) {
    img.src = playing ? gif : stills[scrub.value];
    play.textContent = playing ? "Stop GIF" : "Play GIF";
  }
  scrub.oninput = () => playback(false);
  play.onclick = () => playback(img.src !== gif);
  playback(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  $("motionPreview").hidden = false;
}

export async function showSavedSkeleton(signal) {
  const saved = latest ?? (await call("cuelab_saved_skeleton",{},signal)).replay;
  if (!saved) return false;
  showSkeleton(saved,true);
  return true;
}

export function reviewPoses({clip,demo}, approved) {
  const status = $("motionStatus"), focus = $("motionFocus");
  const poses = keyPoses(clip);
  $("motionControls").hidden = !poses.length;
  const controller = new AbortController(), signal = controller.signal;
  const cards = $("motionCards");
  let models;
  const progress = message => { status.textContent = message; };
  cards.replaceChildren();
  if (poses.length) focus.value = initialFocus(clip);
  const rows = poses.map((p,i) => {
    const card = document.createElement("div"), canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 400;
    const note = document.createElement("small");
    card.append(`Pose ${i+1} · ${(p.t/1000).toFixed(1)} s`,canvas,note);
    cards.append(card);
    return {card,canvas,note};
  });
  function redraw() {
    rows.forEach(({canvas},i) => drawPoints(canvas.getContext("2d"),poses,i,360,400,focus.value));
  }
  function record(i,task,image) {
    const row = rows[i];
    row.note.textContent = "Hi3D task " + task.task_id;
    if (task.status !== "succeeded") return;
    if (image && !row.image) {
      row.image = document.createElement("img");
      row.image.alt = "Hi3D skeleton for pose " + (i+1);
      row.image.referrerPolicy = "no-referrer";
      row.image.src = https(task.assets[0].url);
      row.canvas.before(row.image);
    } else if (!image && !row.link) {
      row.link = Object.assign(document.createElement("a"),{href:https(task.model_page_url),
        target:"_blank",rel:"noreferrer",textContent:"Inspect 3D model"});
      row.card.append(row.link);
      row.note.hidden = true;
    }
  }
  const request = (name,args) => call(name,args,signal);
  async function assemble() {
    progress("Assembling the skeleton GIF…");
    focus.disabled = true;
    try {
      const {motionGif} = await import("./motion-gif.js");
      const urls = [];
      for (const model of models) {
        const task = await request("get_task",{task_id:model.task_id});
        const glbs = task.assets.filter(a => a.format === "GLB");
        urls.push(https((glbs.find(a => a.url.includes("/preview/")) ?? glbs[0]).url));
      }
      const {blob,stills} = await motionGif(poses,urls,focus.value,signal);
      signal.throwIfAborted();
      if (latest) URL.revokeObjectURL(latest.gif);
      latest = {gif:URL.createObjectURL(blob),stills,models:models.map(m => m.model_page_url),
        label:"Previous webcam check"};
      showSkeleton(latest,false);
      progress("Your three-second skeleton GIF is ready.");
    } catch (err) {
      if (!signal.aborted) progress(err.message + " Change the highlight to retry assembly at no charge.");
    } finally {
      if (!signal.aborted) focus.disabled = false;
    }
  }
  focus.onchange = () => { redraw(); if (models) assemble(); };
  redraw();
  if (demo || new URLSearchParams(location.search).has("video")) {
    progress("Rehearsal only. No credits spent.");
  } else if (!approved || !poses.length) {
    const reason = !poses.length
      ? "Too few visible poses for a new Hi3D model. Try again with the moving parts in view."
      : $("gifBudget").textContent || "No new Hi3D model for this check.";
    progress(reason + " No credits spent.");
    showSavedSkeleton(signal).catch(err => {
      if (!signal.aborted) progress(status.textContent + " " + err.message);
    });
  } else {
    generateSkeletons(poses,request,progress,record).then(results => {
      if (signal.aborted) return;
      models = results;
      return assemble();
    }).catch(err => {
      if (!signal.aborted) progress(err.message + " Stopped without retrying. Check your Hi3D tasks before another paid test.");
    });
  }
  return () => {
    controller.abort();
    focus.onchange = $("motionPlay").onclick = $("motionFrame").oninput = null;
    focus.disabled = false;
    $("motionPreview").hidden = true;
    $("motionGif").removeAttribute("src");
    $("motionDownload").removeAttribute("href");
    $("modelLinks").replaceChildren();
    cards.replaceChildren();
  };
}
