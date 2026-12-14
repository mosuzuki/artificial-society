import os,sys,time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(proxy={"server":os.environ["HTTPS_PROXY"],"bypass":"127.0.0.1"} if os.getenv("HTTPS_PROXY") else None,executable_path=os.getenv("CHROMIUM"),args=['--enable-unsafe-swiftshader','--enable-precise-memory-info'])
 page=b.new_page(ignore_https_errors=bool(os.getenv("TEST_PROXY_CA")),viewport={"width":1440,"height":900})
 errors=[]
 page.on('pageerror',lambda e: (print(e),errors.append(str(e))))
 page.goto(sys.argv[1],timeout=90000)
 page.set_default_timeout(35000)
 page.wait_for_selector("#clock:not(:empty)")
 page.click('[data-tab=health]')
 assert page.input_value('#duration7')=='100'
 page.click('#advanced6 summary')
 for k,v in dict(population=10,initial=2,flights=0).items():page.fill('#'+k+'6',str(v))
 page.select_option('#mode8','MAX')
 page.click('#presets8 button:text-is("365")')
 t=time.time()
 page.click('#launch6')
 print('launch',page.inner_text('#status8'),page.inner_text('#error7'),flush=True)
 page.wait_for_function('document.querySelector("#status8").textContent.includes("Completed")',timeout=250000)
 print('completed',time.time()-t,page.inner_text('#status8'),page.inner_text('#headline'),page.evaluate('performance.memory.usedJSHeapSize'),flush=True)
 assert page.locator('#main7 .chart').count()==5
 assert page.get_attribute('#dashboard','data-tick')=='1051200'
 page.select_option('#span8','30')
 page.fill('#end8','100')
 page.locator('#end8').blur()
 page.wait_for_function('document.querySelector("#main7").textContent.includes("70 d")')
 page.select_option('#mode8','Visual')
 page.wait_for_selector('canvas[data-tick="1051200"]')
 print('365 ok',errors,flush=True)
 assert not errors
