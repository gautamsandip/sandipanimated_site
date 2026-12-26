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

Open `/admin/` and sign in with GitHub. Only the `gautamsandip` account gets in. A sign-in lasts 8 hours.

One-time setup:

1. Signed in to GitHub as `gautamsandip`, open https://github.com/settings/apps/new and fill in:
   - **GitHub App name:** anything, such as `sandip-site-studio`
   - **Homepage URL:** your site's address
   - **Callback URL:** your site's address followed by `/auth/callback`
   - **Webhook:** untick **Active**
   - **Repository permissions > Contents:** Read and write
   - **Where can this app be installed:** Only on this account
2. Create it. Copy the **Client ID**, then choose **Generate a new client secret** and copy that too.
3. Choose **Install App**, then **Only select repositories**, and pick this repository.
4. In Netlify, open **Project configuration > Environment variables** and add:
   - `ADMIN_GITHUB_CLIENT_ID`
   - `ADMIN_GITHUB_CLIENT_SECRET` (mark it as secret)
5. Deploy the site again.

Never put the secret in a file or in GitHub. If your site's address changes, update the callback URL. To sign out everywhere, generate a new secret, replace it in Netlify, deploy, and delete the old one.

On your own computer, `/admin/` opens without signing in, but it cannot publish.

## Where things are

| What | Where |
| --- | --- |
| Name, intro, links, skills, colors, sections | `src/data/site.json` |
| Color of each 3D object | `theme.hues` in `src/data/site.json` |
| Projects, experience, education, news, blog | `src/content/` |
| Project filters | `src/lib/categories.ts` |
| Project cards and case study layout | `src/components/ProjectCard.astro`, `src/pages/projects/[slug].astro` |
| 3D scenes, camera and water | `src/engine/index.js` |
| 3D objects | `src/engine/shapes.js` |
| Home page | `src/pages/index.astro` |
| Project and home page images | `public/images/projects/`, `public/images/home/` |
| Styles | `src/styles/site.css` |
| Studio | `src/lib/admin.js` |
| Studio sign-in | `netlify/edge-functions/admin.js` |

The home page shows projects marked `featured`. Each project's title, `lead`, first number in `facts` and `coverImage` are
shared by the home page, the Projects page and its case study.

Each project picks its 3D object with `shape:`. To add an object, write a builder in
`shapes.js` and add it to `SHAPES`. It then appears in the studio too.

New write-ups work best as `.md` files. In `.mdx` files, `<` and `{` have a special meaning.

## Contact form

The form uses Netlify Forms. Turn on form detection in Netlify under **Forms**, then add an
email notification to receive messages in your inbox.
