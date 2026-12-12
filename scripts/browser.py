"""Run against a local HTTP server or the deployed Pages site; requires Python Playwright."""
import os, json, tempfile, pathlib, re
from playwright.sync_api import sync_playwright

url=os.environ.get("URL","http://127.0.0.1:8001/")
if url.startswith("http://127.0.0.1:8001/"):
    import http.server, threading
    server=http.server.ThreadingHTTPServer(("127.0.0.1",8001),http.server.SimpleHTTPRequestHandler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser=p.chromium.launch(
        proxy={"server":os.environ["HTTPS_PROXY"],"bypass":"127.0.0.1"} if os.getenv("HTTPS_PROXY") else None,
        executable_path=os.getenv("CHROMIUM"),args=["--enable-unsafe-swiftshader","--enable-precise-memory-info"])
    page=browser.new_page(ignore_https_errors=bool(os.getenv("TEST_PROXY_CA")),viewport={"width":1280,"height":800})
    errors=[]
    page.on("requestfailed", lambda r: print(r.url, r.failure,flush=True))
    page.on("pageerror",lambda e:(print(e.stack,flush=True),errors.append(str(e))))
    page.set_default_timeout(60000)
    page.goto(url,timeout=100000)
    page.wait_for_selector("#clock:not(:empty)")
    page.click("#pause")
    page.wait_for_selector("canvas",timeout=90000)
    page.click('[data-tab="lab"]')
    page.click("#reset")
    page.click('[data-tab="person"]')
    page.click("#pause")
    page.wait_for_timeout(1200)
    perf=page.evaluate("""async()=>{
      const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2');
      const info=gl.getExtension('WEBGL_debug_renderer_info');
      const start=performance.now();let frames=0;
      await new Promise(resolve=>{function step(){frames++;if(performance.now()-start<5000)requestAnimationFrame(step);else resolve()}requestAnimationFrame(step)});
      return {renderer:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
        frames,seconds:(performance.now()-start)/1000,heapBytes:performance.memory.usedJSHeapSize};
    }""")
    perf["fps"]=perf["frames"]/perf["seconds"]
    perf["browser"]=browser.version
    perf["viewport"]=page.viewport_size
    print("Rendering",perf,flush=True)
    page.click("#pause")
    page.click("#cut")
    page.click("#plus")
    page.click("#all")
    for tab in ["mobility","contacts","analytics"]:
        page.click('[data-tab="'+tab+'"]')
        page.wait_for_selector("#"+tab)
    page.click("#calculate")
    page.wait_for_selector("#centralInfo:has-text('Betweenness')")
    assert "reciprocal totals verified" in page.inner_text("#analysis")
    with page.expect_download() as capture:
        page.click("#tableJSON")
    sample=json.loads(capture.value.path().read_text())
    assert len(sample["rows"]) and sample["rows"][0]["duration"]>=0
    page.select_option("#table","matrix")
    with page.expect_download() as capture:
        page.click("#tableCSV")
    assert 'meta_modelVersion' in capture.value.path().read_text()
    print("Event rows",len(sample["rows"]),flush=True)
    page.click('[data-tab="person"]')
    page.click("#fast")
    page.click("#next")
    page.click("#follow")
    for tab in ["monitor","social","person","ai"]:
        page.click('[data-tab="'+tab+'"]')
        page.wait_for_timeout(400)
        assert page.locator("#"+tab).is_visible()
    page.select_option("#policy","hybrid")
    page.fill("#ai-count","50")
    page.click("#apply")
    page.click("#pause")
    page.wait_for_function("""/Applied\\s+[1-9]/.test(document.querySelector("#usage").innerText)""",timeout=30000)
    page.click("#pause")
    page.wait_for_timeout(700)
    print("AI",page.inner_text("#usage"),flush=True)
    assert re.search(r"Applied\s+[1-9]",page.inner_text("#usage"))
    page.click('[data-tab="lab"]')
    page.click("#save")
    page.wait_for_function("document.querySelector('#message').textContent.startsWith('Saved Original')")
    print("Saved",page.inner_text("#message"),flush=True)
    page.click("#fork")
    page.wait_for_timeout(1000);print(page.inner_text("#message"),page.inner_text("#worldName"),flush=True)
    page.wait_for_function("document.querySelector('#worldName').textContent.includes('Branch')")
    page.click("#restore")
    page.wait_for_function("document.querySelector('#worldName').textContent.includes('Original')")
    page.fill("#steps","120")
    page.fill("#repeats","2")
    page.click("#compare")
    page.wait_for_function("!document.querySelector('#resultFile').disabled",timeout=100000)
    print("Comparison",page.inner_text("#results")[:400],flush=True)
    with page.expect_download() as capture:page.click("#archive")
    file=pathlib.Path(tmp)/"world.json.gz"
    capture.value.save_as(file)
    page.set_input_files("#file",file)
    page.click("#import")
    page.wait_for_function("document.querySelector('#message').textContent.startsWith('Imported')")
    page.click("#reset")
    page.click('[data-tab="person"]')
    page.click('[data-tab="island"]')
    page.fill("#geo-population","120")
    page.fill("#geo-districts","4")
    page.click("#create")
    page.wait_for_selector("#newStatus:has-text('paused')")
    page.wait_for_selector("#stats:has-text('120')")
    page.set_viewport_size({"width":390,"height":844})
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.set_viewport_size({"width":1280,"height":800})
    assert not page.inner_text("#error"),page.inner_text("#error")
    assert not errors,errors
    # A dedicated blank page on this origin avoids including UI or WebGL allocations.
    head=browser.new_page(ignore_https_errors=bool(os.getenv("TEST_PROXY_CA")))
    head.goto(url.split('?')[0]+'package.json')
    perf["runs"]=head.evaluate("""async()=>{
     const {Simulation}=await import('./src/model/engine.js');
     const results=[];
     for(const seed of [42,43,44]){
       const w=new Simulation({seed});
       const start=performance.now();
       w.run(720);
       results.push({seed,ticks:w.tick,population:w.agents.length,ms:performance.now()-start,heapBytes:performance.memory.usedJSHeapSize});
     }
     return results;
    }""")
    print("RESULT",json.dumps(perf),flush=True)
    browser.close()
