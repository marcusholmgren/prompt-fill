# PromptFill

Fill prompt templates in the browser. PromptFill finds the placeholders in a template, gives you a form field for each one, and shows the finished prompt live, ready to copy. Everything stays on your device: no backend, no account, and it works offline as a PWA.

## Features

- **Two placeholder syntaxes**
  - Python format style: `{name}`, with `{{` and `}}` as literal braces.
  - Jinja2 style: `{{ name }}` and dotted paths like `{{ user.name }}`. Also supports `{% if %}` / `{% elif %}` / `{% else %}`, `{% for x in items %}`, whitespace control (`{%- -%}`) and the filters `default`, `upper`, `lower`, `title`, `capitalize`, `trim` and `join`.
- **Smart form:** one field per variable, in order of first use. Lists get a list input, conditions get a checkbox, and code or context fields get a multi-line box.
- **Live preview:** unfilled placeholders are highlighted, and copying warns you if any are left.
- **File loading:** drag in or open `.txt` / `.md` files, and the syntax is detected automatically. Replacing the template can be undone.
- **Prompt library:** stored in IndexedDB, with tags, search, Markdown download and JSON import/export.
- **Syntax guide:** a cheat sheet with examples you can insert.

## Development

```sh
npm install
npm run dev      # start the dev server
npm test         # unit and component tests (Vitest + Testing Library)
npm run check    # type-check (svelte-check)
npm run build    # production build in dist/
```

Built with Svelte 5, TypeScript, Vite and Tailwind CSS.

## Layout

| Path | What it holds |
| --- | --- |
| `src/lib/template.ts` | Template parser and renderer for both syntaxes (pure, no DOM) |
| `src/lib/workspaceState.ts` | Workspace persistence in `localStorage` and the defaults |
| `src/lib/db.ts` | IndexedDB prompt library |
| `src/lib/downloads.ts` | Markdown and JSON export |
| `src/lib/stores/` | Shared reactive stores (library, toasts) |
| `src/lib/components/` | UI components |

## License

See [LICENSE](LICENSE).
