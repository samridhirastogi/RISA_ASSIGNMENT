# Renders slides.html -> PDF (and PNG previews) with headless Microsoft Edge.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$prof = Join-Path $env:TEMP "slides-edge-profile"
$url = "file:///" + ($dir -replace '\\', '/') + "/slides.html"
Start-Process -FilePath $edge -ArgumentList @("--headless=new", "--disable-gpu", "--user-data-dir=$prof", "--no-pdf-header-footer", "--print-to-pdf=$dir\Samridhi_Rastogi_RISA_Growth_Strategy.pdf", $url) -Wait
Start-Process -FilePath $edge -ArgumentList @("--headless=new", "--disable-gpu", "--hide-scrollbars", "--user-data-dir=$prof", "--window-size=1600,2700", "--screenshot=$dir\slides_preview.png", $url) -Wait
