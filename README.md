# CA MASTERY

A local-first learning management system for **CA Intermediate, January 2027**, Group I (Papers 1–3) and Group II (Papers 4–6). It's built from two source documents:

- `CA_Inter_Jan2027_Group1_Complete_Academic_Mastery_Encyclopedia.docx` (533 pages)
- `CA_Inter_Jan2027_Group2_Complete_Academic_Intelligence_Master_Knowledge_Library.docx` (1,067 pages)

It has no AI tutor, no external LLM or API, no cloud database and no login. After the first load, everything runs offline from IndexedDB and a service worker.

## Start

```powershell
cd ca-mastery
npm start
```

Then open **http://localhost:4173/**. The first visit imports the academic library (about 13 MB of JSON) into the browser's IndexedDB. This takes a few seconds and shows a progress bar.

To use a different port: `node server.mjs --port 5000`.

### Rebuild from the source documents (optional)

The generated data is already in `data/academic/`. To regenerate it:

```powershell
npm install
npm run build
```

`build` runs four steps:

1. `vendor`: copies Chart.js, Lucide and the fonts into `public/vendor`.
2. `extract`: unzips the DOCX files into `source/raw/`.
3. `build:data`: parses both DOCX files into `data/academic/**` and writes `coverage-audit.json`.
4. `precache`: writes the offline file list.

