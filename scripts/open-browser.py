"""Run against a local HTTP server or the deployed Pages site; requires Python Playwright."""
import os, json, tempfile, pathlib, re
from playwright.sync_api import sync_playwright

url=os.environ.get("URL","http://127.0.0.1:8003/")
if url.startswith("http://127.0.0.1:8003/"):
    import http.server, threading
    server=http.server.ThreadingHTTPServer(("127.0.0.1",8003),http.server.SimpleHTTPRequestHandler)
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
    def tab(name):
        page.click('[data-tab="'+name+'"]')
    def download(button):
        with page.expect_download() as cap:
            page.click(button)
        return cap.value.path().read_text()
    page.locator(".maptag",has_text="Airport").first.click()
    page.wait_for_selector("#mapInfo:has-text('Airport today')")
    page.click("#mapInfo")
    page.click("#zoom6")
    page.wait_for_selector('canvas[data-flight]')
    page.click("#pause")
    perf=page.evaluate("""async()=>{
      const start=performance.now();let frames=0;
      await new Promise(resolve=>{function step(){frames++;if(performance.now()-start<5000)requestAnimationFrame(step);else resolve()}requestAnimationFrame(step)});
      return {frames,seconds:(performance.now()-start)/1000,heapBytes:performance.memory.usedJSHeapSize};
    }""")
    perf.update({"fps":perf["frames"]/perf["seconds"],"browser":browser.version,"viewport":page.viewport_size,"initialPopulation":1000})
    page.click("#pause")
    print("Performance",perf,flush=True)
    if os.getenv("SHOT"):
        page.screenshot(path=os.environ["SHOT"]+"-airport.png")
    tab("health")
    assert page.input_value("#r0")=="2.5"
    page.fill("#r0","30")
    assert page.input_value("#rSlider")=="30"
    page.locator("#rSlider").press("Home")
    assert page.input_value("#r0")=="0"
    page.fill("#duration7","1")
    page.click("#advanced6 summary")
    for k,v in dict(population=60,initial=3,seats=8,flights=2).items():
        page.fill("#"+k+"6",str(v))
    page.select_option("#preset6","mild")
    assert page.input_value("#p-symptoms")=="0.6"
    page.check("#live-vaccine-on")
    page.click("#launch6")
    page.wait_for_selector('canvas[data-layer="health"]')
    page.wait_for_selector("#main7 .chart")
    page.click("#pause7")
    page.click(".pin7.clinic")
    page.wait_for_selector("#mapInfo:has-text('inpatients')")
    page.click("#mapInfo")
    page.click("#pause7")
    page.click("#healthFast")
    page.wait_for_function('document.querySelector("#dashboard").dataset.tick==="2880"')
    assert page.inner_text("#pause")=="Resume"
    page.click("#healthFast")
    page.wait_for_selector('canvas[data-tick="2880"][data-flight="offshore"]')
    assert page.locator("#main7 svg").count()==5
    if os.getenv("SHOT"):
        page.locator(".scroll").evaluate("(e)=>e.scrollTop=0"); page.screenshot(path=os.environ["SHOT"]+"-health.png")
    cards=page.locator('#headline .healthmetrics b').all_text_contents()
    page.click("#setup > summary")
    page.check("#live-border-on")
    page.click("#apply6")
    page.wait_for_selector("#message6:has-text('Applied')")
    tab("methods")
    data=json.loads(download("#saveJSON"))
    x=data["rows"][0]["outcomes"]
    assert x["doses"]==36 and x["arrivals"]==16 and x["local"]==0 and x["balance"]==0 and x["departures"]>0
    assert int(cards[0])==x["present"] and int(cards[2])==x["current"]
    assert any(e["type"]=="live" for e in data["rows"][0]["log"])
    page.select_option("#data6","movements")
    assert len(download("#saveCSV").splitlines())==x["arrivals"]+x["departures"]+1
    tab("lab")
    page.click("#save")
    page.wait_for_function("document.querySelector('#message').textContent.startsWith('Saved Original')")
    page.click("#reset")
    page.click("#restore")
    page.wait_for_function("document.querySelector('#message').textContent.startsWith('Restored')")
    tab("methods")
    page.select_option("#data6","experiment")
    assert json.loads(download("#saveJSON"))==data
    tab("scenarios")
    page.click("#compare6")
    page.wait_for_selector("#compJSON",timeout=120000)
    study=json.loads(download("#compJSON"))
    assert len(study["rows"])==5 and len(download("#compCSV").splitlines())==6
    assert study["rows"][0]["doses"]==0 and study["rows"][3]["doses"]==36
    page.set_viewport_size({"width":390,"height":844})
    for screen in ["scenarios","island","health","methods"]:
        tab(screen)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),screen
    tab("health")
    page.click("#reset7")
    page.wait_for_selector("#headline:has-text('Ready')")
    assert page.input_value("#r0")=="2.5"
    page.click("#pause7")
    page.wait_for_function("Number(document.querySelector('canvas').dataset.tick)>0")
    page.click("#pause7")
    assert not page.inner_text("#error"),page.inner_text("#error")
    assert not errors,errors
    perf.update({"outcomes":x,"restoreMatched":True,"tick":2880,"charts":5,"arms":len(study["rows"]),"mobileWidth":390})
    print("RESULT",json.dumps(perf),flush=True)
    browser.close()
