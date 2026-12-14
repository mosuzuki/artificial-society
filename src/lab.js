import { $, pair, esc } from "./panels.js";
import { restore, snapshot } from "./statistics.js";
import { fork, difference } from "./experiment.js";
import { csv } from "./data.js";

import { observe } from "./observation.js";

function db(method, ...args) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("society-03", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("worlds");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const conn = request.result,
        tx = conn.transaction("worlds", "readwrite");
      const op = tx.objectStore("worlds")[method](...args);
      tx.oncomplete = () => {
        conn.close();
        resolve(op.result);
      };
      tx.onabort = () => {
        conn.close();
        reject(tx.error);
      };
    };
  });
}
async function pack(s, gzip) {
  const raw = new Blob([JSON.stringify(s)], { type: "application/json" });
  return gzip
    ? new Response(
        raw.stream().pipeThrough(new CompressionStream("gzip")),
      ).blob()
    : raw;
}
async function unpack(file) {
  if (!file) throw Error("Select a checkpoint");
  const marker = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const raw =
    marker[0] === 31 && marker[1] === 139
      ? new Response(file.stream().pipeThrough(new DecompressionStream("gzip")))
      : file;
  const s = JSON.parse(await raw.text());
  if ((s.air?.initial ?? s.population) > 3000 || s.legacy || !s.island)
    throw Error("Viewer requires an island with up to 3,000 residents");
  return s;
}
function worker(payload, progress) {
  return new Promise((resolve, reject) => {
    const task = new Worker(new URL("./worker.js", import.meta.url), {
      type: "module",
    });
    task.onmessage = ({ data }) => {
      if (data.day || data.done) return progress(payload.arm, data.day);
      task.terminate();
      if (data.error) reject(Error(data.error));
      else resolve(data.results);
    };
    task.onerror = (e) => {
      task.terminate();
      reject(Error(e.message));
    };
    task.postMessage(payload);
  });
}
export function laboratory(current, load, download) {
  const info = (s) => ($("message").textContent = s);
  const safe = (id, action) => {
    $(id).onclick = async () => {
      $(id).disabled = true;
      try {
        info("Working…");
        info((await action()) ?? "Ready");
      } catch (e) {
        info(e.message);
      } finally {
        $(id).disabled = false;
      }
    };
  };
  const refresh = async (id) => {
    const list = await db("getAllKeys");
    $("saved").replaceChildren(...list.map((k) => new Option(k, k)));
    if (id) $("saved").value = id;
  };
  const read = async () => unpack(await db("get", $("saved").value));
  const gzip = () => $("gzip").checked;
  if (!globalThis.CompressionStream) {
    $("gzip").checked = false;
    $("gzip").disabled = true;
  }
  safe("save", async () => {
    const w = current(),
      id = w.meta.id + " · " + w.tick + " · " + crypto.randomUUID().slice(0, 8);
    const file = await pack(snapshot(w, id), gzip());
    await db("add", file, id);
    await refresh(id);
    return "Saved " + id + " · " + (file.size / 1e6).toFixed(2) + " MB";
  });
  safe("restore", async () => {
    load(restore(await read()));
    return "Restored · paused";
  });
  safe("remove", async () => {
    const key = $("saved").value;
    if (key && confirm("Delete " + key + "?")) {
      await db("delete", key);
      await refresh();
    }
  });
  safe("import", async () => {
    load(restore(await unpack($("file").files[0])));
    return "Imported · paused";
  });
  safe("csv", async () =>
    download(new Blob([csv(current())], { type: "text/csv" }), "research.csv"),
  );
  safe("observed", async () => download(observe(current()), "observed.json"));
  safe("archive", async () =>
    download(
      await pack(snapshot(current()), gzip()),
      "world.json" + (gzip() ? ".gz" : ""),
    ),
  );
  for (const p of current().island.places.filter((p) => p.type === 2))
    $("facility").add(new Option("Shop " + p.id, p.id));
  function conditions() {
    if (!$("design").reportValidity()) throw Error("Check trial settings");
    const changes = {};
    for (const id of [
      "supply",
      "contact",
      "facility",
      "first",
      "last",
      "headway",
      "vehicles",
      "capacity",
      "lines",
      "workStart",
      "schoolStart",
      "close",
      "rain",
      "fare",
      "area",
      "population",
      "districts",
      "facilities",
      "spacing",
    ])
      if ($(id).value !== "") changes[id] = +$(id).value;
    if ($("trialPolicy").value) changes.policy = $("trialPolicy").value;
    return changes;
  }
  safe("fork", async () => {
    const w = fork(
      await read(),
      "Branch " + crypto.randomUUID().slice(0, 6),
      conditions(),
    );
    load(w);
    return "Forked · paused. Save to keep this branch.";
  });
  safe("compare", async () => {
    if (!$("steps").reportValidity()) throw Error("Choose 1–365 days.");
    const changes = conditions(),
      args = {
        steps: 2880 * +$("steps").value,
        repeats: +$("repeats").value,
        checkpoint: await read(),
      };
    $("results").textContent = "Computing both arms…";
    $("resultFile").disabled = true;
    try {
      let done = 0;
      const progress = (arm, day) => {
        if (!day) done++;
        $("results").textContent =
          done +
          " complete · " +
          (args.repeats * 2 - done) +
          " remaining" +
          (day ? " · " + arm + " day " + day : "");
      };
      const [a, b] = await Promise.all([
        worker({ ...args, arm: "A", changes: {} }, progress),
        worker({ ...args, arm: "B", changes }, progress),
      ]);
      const comparisons = a.map((x, i) => ({
        control: x,
        intervention: b[i],
        delta: difference(x, b[i]),
      }));
      $("results").innerHTML =
        "<h3>Intervention − control</h3><small>" +
        esc(args.checkpoint.checkpoint) +
        " · " +
        args.steps / 2880 +
        " days</small>" +
        comparisons
          .map(
            ({ delta }, i) =>
              "<h3>Pair " +
              (i + 1) +
              "</h3>" +
              Object.entries(delta)
                .map(([k, v]) => pair(k, v == null ? "—" : +v.toFixed(3)))
                .join(""),
          )
          .join("");
      $("resultFile").disabled = false;
      $("resultFile").onclick = () => download(comparisons, "comparison.json");
      return comparisons.length + " paired runs complete";
    } catch (e) {
      $("results").textContent = "";
      throw e;
    }
  });
  safe("logging", async () => {
    if (!$("recording").reportValidity())
      throw Error("Invalid recording settings");
    const w = current();
    Object.assign(w.config, {
      interval: +$("interval").value,
      frames: +$("frames").value,
      aggregate: $("aggregate").checked,
      visitorLogDays: +$("logDays8").value,
    });
    if (w.contacts) {
      const s = w.contacts;
      s.c.limit = +$("eventLimit8").value;
      for (const row of s.events.splice(
        0,
        Math.max(0, s.events.length - s.c.limit),
      )) {
        s.dropped++;
        s.through = Math.max(s.through, row[0]);
      }
    }
    w.frames = w.frames.slice(-w.config.frames);
    return "Recording updated";
  });
  refresh().catch((e) => info(e.message));
}
