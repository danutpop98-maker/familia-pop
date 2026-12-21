#!/bin/sh
# Construiește familia-pop.html (fișier unic) și, opțional, varianta web pentru GitHub Pages în web/.
cd "$(dirname "$0")"
build() { # $1 = fișier de ieșire, $2 = text suplimentar în <head>
  { sed "s#<!--FP_HEAD_EXTRA-->#$2#" src/01-head.html
    printf '<script id="fp-core">\n'; cat src/02-core.js; printf '</script>\n'
    printf '<script id="fp-app">\n'; cat src/03-app.js src/04-app2.js src/05-dashboard.js src/06-sync.js
    printf '\nwindow.FPApp.init(); if (window.FPApp.afterInit) window.FPApp.afterInit();\n</script>\n</body>\n</html>\n'
  } > "$1"
}
build familia-pop.html ""
# Varianta web (GitHub Pages): index.html + config.js + manifest + service worker + iconițe
mkdir -p web
EXTRA='<script src="config.js"></script><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="Familia Pop">'
build web/index.html "$EXTRA"
if [ -f supabase/config.js ]; then cp supabase/config.js web/config.js; else printf '// Completat la publicare cu adresa și cheia publică Supabase.\nwindow.FP_SYNC_CONFIG = null;\n' > web/config.js; fi
cp supabase/manifest.webmanifest web/
cp supabase/icons/icon-180.png supabase/icons/icon-192.png supabase/icons/icon-512.png web/
BUILD=$(cat web/index.html web/config.js | shasum | cut -c1-10)
sed "s#__BUILD__#$BUILD#" supabase/sw.template.js > web/sw.js
