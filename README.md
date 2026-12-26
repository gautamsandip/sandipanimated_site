# Sandip Gautam: personal site

Built with Astro and Three.js. The site is static, so it needs no server or database.

## Run it

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # writes the finished site to dist/
```

Netlify builds it from `netlify.toml`. Every push to the main branch updates the site.

## Edit it in the browser

Open `/admin/`. You can try everything without signing in. To publish, connect GitHub:

1. Create a fine-grained token at https://github.com/settings/personal-access-tokens/new
2. Give it access to this repository only, with **Contents: Read and write**.
3. Paste it into the studio. It is sent only to GitHub.

Anyone can open `/admin/`, but nobody can change the site without a token.

## Where things are

| What | Where |
| --- | --- |
| Name, intro, links, skills, colors, sections | `src/data/site.json` |
| Color of each 3D object | `theme.hues` in `src/data/site.json` |
| Projects, experience, education, news, blog | `src/content/` |
| 3D scenes, camera and water | `src/engine/index.js` |
| 3D objects | `src/engine/shapes.js` |
| Home page | `src/pages/index.astro` |
| Still images for the home page | `public/images/home/` |
| Styles | `src/styles/site.css` |
| Studio | `src/lib/admin.js` |

The home page shows projects marked `featured`. Their `home…` fields set the title, text and
image used there. Only one 3D canvas ever runs: `src/lib/client.js` moves it to the panel on
screen and the others show a still image.

Each project picks its 3D object with `shape:`. To add an object, write a builder in
`shapes.js` and add it to `SHAPES`. It then appears in the studio too.

New write-ups work best as `.md` files. In `.mdx` files, `<` and `{` have a special meaning.

## Contact form

The form uses Netlify Forms. Turn on form detection in Netlify under **Forms**, then add an
email notification to receive messages in your inbox.
