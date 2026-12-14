const fs = require("fs");
let js = require("esbuild").buildSync({
  entryPoints: ["game.js"],
  bundle: true,
  minify: true,
  write: false,
  legalComments: "inline",
}).outputFiles[0].text;
let html = fs
  .readFileSync("ui.html", "utf8")
  .replace(
    /FONT(\d)(i?)/g,
    (_, n, i) =>
      "data:font/woff2;base64," +
      fs
        .readFileSync(
          "node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-" +
            n +
            "00-" +
            (i ? "italic" : "normal") +
            ".woff2",
        )
        .toString("base64"),
  )
  .replace("/*CODEHERE*/", () => js.replace(/<\/script/gi, "<\\/script"));
html = html.replace("MAPDATA", fs.readFileSync("map.png").toString("base64"));
let licenses = ["three", "@fontsource/barlow-condensed"]
  .map((n) => fs.readFileSync("node_modules/" + n + "/LICENSE", "utf8"))
  .join("\n");
fs.writeFileSync("index.html", html + "\n<!--\n" + licenses + "\n-->");

// Keep the downloadable game at the root and publish only the game on Vercel.
fs.mkdirSync("dist", { recursive: true });
fs.copyFileSync("index.html", "dist/index.html");
