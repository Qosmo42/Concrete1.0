**[Play in the browser](https://pressitall.pages.dev/) · [Source and build guide](https://github.com/saturndec/press-it-all#readme)**

Press It All brings 20 objects and 41 hydraulic press setups to the browser. Hold to press, let go to pause, and drag to look around. Try the steel spring, the stack of coins or the three different soda cans.

### Play offline

Download **press-it-all-web.zip** (about 1 GB), extract it, and open a terminal inside the extracted folder. With Python 3 installed, run

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Visit [localhost](http://127.0.0.1:4173/) in a browser with WebGL 2. The game loads all scenes from this folder. A static web host also works. Opening the HTML directly from disk will block the binary requests in most browsers.

### Modify the game

The **Source code** archives include the player, editable materials, C++ kernels, sound synthesis code and the first can setup. Run `npm ci` and `npm run dev` with Node.js 22 or later. Original code and original game assets are released under MIT. See the included third-party notices for other components.

`SHA256SUMS` contains the checksum of the complete web package.
