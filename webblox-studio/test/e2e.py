import sys,json
from playwright.sync_api import sync_playwright
mobile = len(sys.argv)>1 and sys.argv[1]=='m'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(**(p.devices['Pixel 5'] if mobile else {'viewport':{'width':1280,'height':800}}))
    pg=ctx.new_page(); errs=[]
    pg.on('console',lambda m: errs.append(m.type+': '+m.text) if m.type in('error','warning') else None)
    pg.on('pageerror',lambda e: errs.append('PAGEERR '+str(e)))
    pg.goto('file:///home/claude/wbx/dist/index.html')
    pg.screenshot(path='/tmp/home%s.png'%('m' if mobile else ''))
    pg.set_input_files('#file','/home/claude/wbx/test/sample.rbxlx')
    pg.wait_for_selector('#report:not([hidden])',timeout=15000)
    pg.screenshot(path='/tmp/rep%s.png'%('m' if mobile else ''),full_page=True)
    pg.click('#repPlay'); pg.wait_for_timeout(4000)
    pg.screenshot(path='/tmp/studio%s.png'%('m' if mobile else ''))
    print(pg.inner_text('#clog')); print(pg.inner_text('#fps'), pg.inner_text('#hud'))
    print('\n'.join(errs))
    b.close()
