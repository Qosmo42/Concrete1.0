const fs = require("fs");
let notice =
  "NOVIA project notes\n\nThe following projects informed the feature set. This is an independent implementation. Their application source, product assets and sample databases are not redistributed.\n\nhttps://github.com/DivanshiJain2005/forever\nhttps://github.com/ARQUM21/forever\nhttps://github.com/bradtraversy/proshop-v2\n\nThe customer supplied the NOVIA logo via https://chatgpt.com/s/m_6b2787c4376c8191ab95262cddf6f875 . Store photography is for demonstration. See PHOTOS.txt and https://unsplash.com/license .\n\nThird-party components\n";
for (const [dir, p] of Object.entries(
  require("./package-lock.json").packages,
)) {
  if (!dir || dir.includes("@esbuild/") || !fs.existsSync(dir)) continue;
  const name = fs
    .readdirSync(dir)
    .find((x) => /^licen[sc]e(\.txt|\.md)?$/i.test(x));
  notice +=
    "\n\n" +
    dir +
    " " +
    p.version +
    " " +
    p.license +
    "\n" +
    (name ? fs.readFileSync(dir + "/" + name, "utf8") : "");
}
fs.writeFileSync("THIRD_PARTY.txt", notice);
