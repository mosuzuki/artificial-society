"""Run against a local HTTP server or the deployed Pages site; requires Python Playwright."""
import os, json, tempfile, pathlib, re
from playwright.sync_api import sync_playwright

url=os.environ.get("URL","http://127.0.0.1:8002/")
if url.startswith("http://127.0.0.1:8002/"):
    import http.server, threading
    server=http.server.ThreadingHTTPServer(("127.0.0.1",8002),http.server.SimpleHTTPRequestHandler)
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
    def tab(name):
        page.click('[data-tab="'+name+'"]')
    def download(button):
        with page.expect_download() as cap:
            page.click(button)
        return cap.value.path().read_text()
    tab("health")
    page.click("#secondary summary")
    assert "No disease" in page.inner_text("#dashboard")
    page.click("#introduce")
    page.wait_for_selector('canvas[data-layer="health"]')
    page.wait_for_selector("#dashboard .chart")
    assert page.locator("#dashboard svg").count() == 6
    page.click("#colors")
    page.wait_for_selector('canvas[data-layer="activity"]')
    page.click("#colors")
    page.click("#pause")
    perf=page.evaluate("""async()=>{
      const start=performance.now();let frames=0;
      await new Promise(resolve=>{function step(){frames++;if(performance.now()-start<5000)requestAnimationFrame(step);else resolve()}requestAnimationFrame(step)});
      return {frames,seconds:(performance.now()-start)/1000,heapBytes:performance.memory.usedJSHeapSize};
    }""")
    perf["fps"]=perf["frames"]/perf["seconds"]
    perf["browser"]=browser.version
    perf["viewport"]=page.viewport_size
    page.click("#healthFast")
    page.wait_for_function('Number(document.querySelector("#dashboard").dataset.tick)>640')
    page.click("#pause")
    page.click("#healthFast")
    page.wait_for_function('document.querySelector("canvas").dataset.tick===document.querySelector("#dashboard").dataset.tick')
    tick=int(page.get_attribute("#dashboard","data-tick"))
    page.select_option("#healthTable","epidemic")
    daily=json.loads(download("#healthJSON"))
    stats=daily['rows'][-1]
    assert tick==daily["meta"]["tick"] and stats["alive"]+stats["dead"]==1000
    assert [int(s.replace(",","")) for s in page.locator('#dashboard .healthmetrics b').all_text_contents()][:5]==[stats[k] for k in ['alive','current','dead','ever','R']]
    page.select_option("#healthTable","states")
    states=json.loads(download("#healthJSON"))["rows"]
    assert len(states)==1000
    for k in "SEIR":
        assert sum(a["vital"]=="alive" and a["status"]==k for a in states)==stats[k]
    page.select_option("#healthTable","surveillance")
    csv=download("#healthCSV")
    assert "reports" in csv and "newInfections" not in csv
    if os.getenv("SHOT"):
        page.locator(".scroll").evaluate("(e)=>e.scrollTop=0");page.screenshot(path=os.environ["SHOT"])
    print("Tick",tick,"states",stats,flush=True)
    tab("person")
    page.wait_for_selector("#person h3:has-text('Resident knowledge')")
    tab("lab")
    page.click("#save")
    page.wait_for_function("document.querySelector('#message').textContent.startsWith('Saved Original')")
    page.click("#fork")
    page.wait_for_function("document.querySelector('#worldName').textContent.includes('Branch')")
    page.click("#restore")
    page.wait_for_function("document.querySelector('#worldName').textContent.includes('Original')")
    tab("health")
    page.select_option("#healthTable","epidemic")
    assert json.loads(download("#healthJSON")) == daily
    page.fill("#nRuns","2")
    page.fill("#hours","1")
    page.click("#replicate")
    page.wait_for_selector("#repJSON",timeout=120000)
    rep=json.loads(download("#repJSON"))
    assert len(rep['results'])==2
    assert len(set(x['start']['diseaseSeed'] for x in rep['results']))==2
    page.set_viewport_size({"width":390,"height":844})
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not page.inner_text("#error"),page.inner_text("#error")
    assert not errors,errors
    perf.update({"tick":tick,"states":stats,"replicateSeeds":[x['start']['diseaseSeed'] for x in rep['results']],"restoreMatched":True,"dashboardMatched":True})
    print("RESULT",json.dumps(perf),flush=True)
    browser.close()
