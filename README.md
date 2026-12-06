rot.js

npm install && make

<!--
Horizontal wrapping (east-west map loop) is available as an opt-in option:
  * ROT.Noise.Simplex({wrapX: true, width: W, scale: S})  (period = W / S)
  * ROT.Map.Cellular(w, h, {wrapX: true})                 (topology 4/6/8)
  * ROT.Path.*(t.x, t.y, passable, {topology: n, wrapX: true, width: W})
Omitted, all three behave exactly as before.

Headless verification (no browser needed; requires a compiled lib/, run `make` first):
  node scripts/wrap-test.js      (or `make test-wrap`)
-->
