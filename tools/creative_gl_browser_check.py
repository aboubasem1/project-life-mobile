"""Real Chromium pixel tests for the Creative GL preview component."""
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
with TemporaryDirectory() as folder:
    tmp=Path(folder)
    entry=tmp/"entry.tsx"
    entry.write_text('import React from "react";import {createRoot} from "react-dom/client";import {CreativeGLPreview} from "'+str(ROOT/"projectdashboardv1/src/views/lifeos/CreativeGLPreview.tsx")+'";createRoot(document.getElementById("root")!).render(<CreativeGLPreview/>);')
    # Resolve React from the existing dashboard installation; bundle the actual component.
    import os
    env={**os.environ,"NODE_PATH":str(ROOT/"projectdashboardv1/node_modules")}
    subprocess.run([str(ROOT/"node_modules/.bin/esbuild"),str(entry),"--bundle","--jsx=automatic","--outfile="+str(tmp/"bundle.js")],check=True,env=env)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=["--enable-webgl","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        for width in (320,390,768):
            page=browser.new_page(viewport={"width":width,"height":844})
            errors=[]
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>')
            page.add_script_tag(path=tmp/"bundle.js")
            panel=page.get_by_role("region",name="GL Transition Vorschau")
            expect(panel).to_be_visible()
            canvas=panel.locator("canvas")
            slider=panel.locator('input[type="range"]')
            def frame(p):
                slider.fill(str(p))
                expect(panel.get_by_text(f"Fortschritt: {round(p*100)} %")).to_be_visible()
                return canvas.evaluate("c => c.toDataURL()")
            for effect in ("crosswarp","diagonal","rgb"):
                panel.locator("select").select_option(effect)
                a,mid,b=frame(0),frame(.5),frame(1)
                assert len({a,mid,b})==3, (width,effect)
                assert canvas.evaluate("c=>c.getContext('webgl').getError()") == 0
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors,errors
            expect(panel.get_by_role("alert")).to_have_count(0)
            page.close()
            print(f"PASS Creative GL preview {width}px")
        browser.close()
