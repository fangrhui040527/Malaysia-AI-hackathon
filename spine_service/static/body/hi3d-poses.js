// Test-only UI. Each paid stage consumes three individually quoted tasks.
// The service holds OAuth credentials. The browser sends only angle descriptions.
import { drawPoints, initialFocus, keyPoses, poseDescription } from "./motion-clip.js";

export function stageCost(quotes, images, now = Date.now()) {
  const cap = images ? 10 : 5;
  const total = quotes.reduce((sum,q) => sum + q.estimated_points, 0);
  if (quotes.length !== 3 || new Set(quotes.map(q => q.quote_id)).size !== 3 ||
      quotes.some(q => !q.quote_id || q.can_submit !== true ||
        !Number.isInteger(q.estimated_points) || q.estimated_points < 0 || q.estimated_points > cap ||
        !(q.available_points >= total) || !(Date.parse(q.expires_at) > now))) {
    throw new Error(`Invalid, expired or unaffordable quote. The limit is ${cap} credits per pose at this step.`);
  }
  return total;
}

const $ = id => document.getElementById(id);
function https(value) {
  if (new URL(value).protocol !== "https:") throw new Error("Invalid Hi3D output URL.");
  return value;
}

export function reviewPoses({clip,demo}) {
  const button = $("motionGenerate"), status = $("motionStatus"), focus = $("motionFocus");
  const poses = keyPoses(clip);
  $("motionControls").hidden = !poses.length;
  if (!poses.length) {
    status.textContent = "Too few visible poses in this capture. Try again with the moving parts in view.";
    return;
  }
  const controller = new AbortController(), signal = controller.signal;
  const prompts = poses.map(poseDescription);
  const rehearsal = demo || new URLSearchParams(location.search).has("video");
  const cards = $("motionCards"), list = $("motionPrompts");
  const preview = $("motionPreview"), img = $("motionGif"), play = $("motionPlay");
  const scrub = $("motionFrame"), download = $("motionDownload");
  let url;
  cards.replaceChildren();
  list.replaceChildren();
  focus.value = initialFocus(clip);
  const rows = poses.map((p,i) => {
    const item = document.createElement("li");
    item.textContent = prompts[i] || "Too few connected points.";
    list.append(item);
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
  focus.onchange = redraw;
  redraw();
  $("motionConnect").hidden = true;
  let images = true, quotes, reference, tasks = [];
  const ready = (label,action) => {
    button.disabled = false;
    button.textContent = label;
    button.onclick = async () => {
      if (button.disabled) return;
      button.disabled = true;
      try { await action(); }
      catch (err) {
        if (signal.aborted) return;
        status.textContent = err.message;
        if (action === submit) {
          status.textContent += " Stopped without retrying. Check your Hi3D tasks and charges before starting another test.";
        } else button.disabled = false;
      }
    };
  };
  async function call(name,args) {
    signal.throwIfAborted();
    const r = await fetch("/hi3d/call",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({name,arguments:args}),signal});
    const j = await r.json();
    signal.throwIfAborted();
    if (r.status === 409) $("motionConnect").hidden = false;
    const data = j.structuredContent;
    if (!r.ok || j.isError || !data || data.code) {
      throw new Error(data?.message || j.detail || "Hi3D could not complete the request.");
    }
    return data;
  }
  async function quote() {
    status.textContent = "Getting three free quotes…";
    if (images && !reference) {
      // Optional generic art reference owned by the locally connected Hi3D account.
      const r = await fetch("./models/hi3d-reference.json",{signal});
      if (r.ok) {
        const {task_id} = await r.json();
        const task = await call("get_task",{task_id});
        if (task.status !== "succeeded") throw new Error("Check that the art reference is available in your Hi3D account.");
        reference = task_id;
      }
    }
    quotes = [];
    for (const [i,prompt] of prompts.entries()) {
      const q = images
        ? await call("quote_image_generation",{
          prompt, aspect_ratio:"1:1", model_name:"GPT Image 2",
          ...(reference ? {operation:"edit",source_images:[{task_id:reference,image_index:0}]} : {operation:"text_to_image"}),
        })
        : await call("quote_generation",{
          version:"v3.0", model_type:"flash", license:"private",generation_type:"model_only",
          source_images:[{task_id:rows[i].imageId,image_index:0}],
          prompt:"Reconstruct this exact pose and orientation as one solid, lifelike human sculpture. No base.",
        });
      quotes.push(q);
    }
    const cost = stageCost(quotes,images);
    $("motionConnect").hidden = true;
    status.textContent = `The three poses cost ${quotes.map(q => q.estimated_points).join(" + ")} credits. `
      + (images ? "You can stop after the images." : "Confirm only if the generated images resemble your movement.");
    if (rehearsal) {
      button.textContent = "Preview only · no credits spent";
      return;
    }
    ready(`Generate 3 ${images ? "images" : "private models"} · ${cost} credits`,submit);
  }
  async function submit() {
    try { stageCost(quotes,images); }
    catch (err) {
      status.textContent = err.message;
      ready("Refresh free quotes",quote);
      return;
    }
    status.textContent = "Submitting to Hi3D. Closing the tab cannot cancel charges for submitted tasks.";
    tasks = [];
    for (const [i,q] of quotes.entries()) {
      const task = images ? await call("create_image_generation",{quote_id:q.quote_id})
        : await call("create_generation",{quote_id:q.quote_id,confirmed:true});
      if (!task.task_id) throw new Error("Hi3D did not return a task ID.");
      tasks.push(task);
      rows[i].note.textContent = "Hi3D task " + task.task_id;
    }
    ready("Check submitted tasks",collect);
    await button.onclick();
  }
  async function collect() {
    status.textContent = "Waiting for Hi3D. This can take several minutes.";
    for (const [i,task] of tasks.entries()) {
      let result = task;
      while (result.status !== "succeeded") {
        if (!["running","queued","pending"].includes(result.status)) throw new Error("Check the task status in your Hi3D account.");
        await new Promise(resolve => setTimeout(resolve,1000*Math.max(1,result.next_poll_after || 10)));
        result = await call("get_task",{task_id:task.task_id});
        tasks[i] = result;
      }
      const row = rows[i];
      if (images && !row.imageId) {
        const image = document.createElement("img");
        image.alt = "Hi3D reference for pose " + (i+1);
        image.referrerPolicy = "no-referrer";
        image.src = https(result.assets[0].url);
        row.card.append(image);
        row.imageId = task.task_id;
      } else if (!images && !row.modelId) {
        const a = document.createElement("a");
        a.href = https(result.model_page_url);
        a.target = "_blank";
        a.rel = "noreferrer";
        a.textContent = "Inspect 3D model";
        row.card.append(a);
        row.modelId = task.task_id;
      }
    }
    if (images) {
      status.textContent = "Check the images against the camera points above. Stop here if a pose is wrong.";
      images = false;
      ready("Quote 3 Flash models",quote);
    } else {
      ready("Assemble GIF again · free",assemble);
      await button.onclick();
    }
  }
  async function assemble() {
    status.textContent = "Assembling three Hi3D stills into a GIF…";
    const {motionGif} = await import("./motion-gif.js");
    const urls = [];
    for (const row of rows) {
      const task = await call("get_task",{task_id:row.modelId});
      const glbs = task.assets.filter(a => a.format === "GLB");
      urls.push(https((glbs.find(a => a.url.includes("/preview/")) ?? glbs[0]).url));
    }
    const {blob,stills} = await motionGif(poses,urls,focus.value,signal);
    signal.throwIfAborted();
    if (url) URL.revokeObjectURL(url);
    download.href = url = URL.createObjectURL(blob);
    scrub.value = 0;
    function playback(playing) {
      img.src = playing ? url : stills[scrub.value];
      play.textContent = playing ? "Stop GIF" : "Play GIF";
    }
    scrub.oninput = () => playback(false);
    play.onclick = () => playback(img.src !== url);
    playback(!matchMedia("(prefers-reduced-motion: reduce)").matches);
    preview.hidden = false;
    status.textContent = "Three independent Hi3D poses. To change the highlight in the GIF, assemble it again for free.";
    button.disabled = false;
  }
  ready("Get free Hi3D quote",quote);
  button.disabled = prompts.some(p => !p);
  status.textContent = button.disabled ? "Too few connected joints to describe these poses."
    : rehearsal ? "Rehearsal only. Paid generation is disabled." : "Camera off. No credits spent.";
  return () => {
    controller.abort();
    if (url) URL.revokeObjectURL(url);
    button.onclick = focus.onchange = play.onclick = scrub.oninput = null;
    preview.hidden = true;
    img.removeAttribute("src");
    download.removeAttribute("href");
    cards.replaceChildren();
    list.replaceChildren();
  };
}
