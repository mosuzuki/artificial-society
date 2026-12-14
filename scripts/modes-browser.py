import os,sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(proxy={"server":os.environ["HTTPS_PROXY"],"bypass":"127.0.0.1"} if os.getenv("HTTPS_PROXY") else None,executable_path=os.getenv("CHROMIUM"),args=['--enable-unsafe-swiftshader','--enable-precise-memory-info'])
 page=b.new_page(ignore_https_errors=bool(os.getenv("TEST_PROXY_CA")),viewport={"width":1440,"height":900})
 errors=[]
 page.on('pageerror',lambda e: (print(e),errors.append(str(e))))
 page.goto(sys.argv[1],timeout=90000)
 page.set_default_timeout(60000)
 page.wait_for_selector('canvas[data-tick]')
 page.click('[data-tab=health]')
 page.click('#advanced6 summary')
 for k,v in dict(population=10,initial=2,flights=0).items():page.fill('#'+k+'6',str(v))
 page.fill('#duration7','1')
 page.select_option('#rate8','1000')
 page.evaluate("""async()=>{
 const {Simulation}=await import('./src/model/engine.js');
 const step=Simulation.prototype.step;
 window.results=[];
 Simulation.prototype.step=function(){
 step.call(this);
 if(this.tick===this.untilTick && this.tick===2880) results.push(JSON.stringify([this.agents,this.air,this.epidemic,this.random.state(),this.contacts]));
 };
 window.renderCount=0;
 new MutationObserver(records=>renderCount+=records.length).observe(document.querySelector('canvas[data-tick]'),{attributes:true,attributeFilter:['data-tick']});
 }""")
 for idx,mode in enumerate(['Visual','Fast','MAX'],1):
  page.select_option('#mode8',mode)
  page.evaluate("()=>{window.renderCount=0;window.begin=performance.now();document.querySelector('#launch6').click()}")
  page.wait_for_function("n=>results.length===n && document.querySelector('#status8').textContent.includes('Completed')",arg=idx)
  print(mode,page.evaluate("()=>[(performance.now()-begin)/1000,renderCount,performance.memory.usedJSHeapSize,results.length,results.at(-1)===results[0]]"),flush=True)
  assert page.evaluate("results.at(-1)===results[0]")
  assert page.locator('#main7 .chart').count()==5
  assert page.get_attribute('#dashboard','data-tick')=='2880'
 page.click('#secondary > summary')
 page.fill('#hours','2')
 page.fill('#nRuns','2')
 page.click('#replicate')
 page.wait_for_selector('#repJSON')
 print('Repetition',page.inner_text('#repNotice'),flush=True)
 page.click('#presets8 button:text-is("180")')
 page.click('#extend8')
 page.wait_for_selector('#status8:has-text("Paused")')
 page.click('#pause7')
 page.wait_for_selector('#status8:has-text("Running")')
 page.click('#presets8 button:text-is("Unlimited")')
 page.click('#extend8')
 page.wait_for_selector('#status8:has-text("Unlimited")')
 page.select_option('#mode8','Fast')
 page.click('#pause7')
 page.wait_for_selector('#status8:has-text("Paused")')
 page.select_option('#mode8','Visual')
 page.wait_for_function('document.querySelector("canvas[data-tick]").dataset.tick===document.querySelector("#main7").dataset.tick')
 page.click('#pause7')
 page.click('#stop8')
 page.wait_for_selector('#status8:has-text("Stopped")')
 print(page.inner_text('#status8'),flush=True)
 page.click('#reset7')
 page.wait_for_selector('#status8:has-text("Ready")')
 assert page.input_value('#duration7')=='100'
 assert not errors
 print('ok')
