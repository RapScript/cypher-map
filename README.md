# Cypher Map

A map of freestyle cyphers.

## Start local webserver
python -m http.server 8080

http://127.0.0.1:8080/docs/

## Update resource tag to make changes in data visible
+ change `resourceVersionTag` in map.js maybe also version in index.html (<script src="map.js?v=2026-03-13_1"></script>)

## Deploy
Just push to `main`: `git push origin main`.
The content is shipped from GitHub automatically, GitHub Pages serves `docs/` a minute or two after the push.
