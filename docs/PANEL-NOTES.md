# Panel Q&A notes

Moved here from comments in `globals.css` so the shipped code stays clean.

**How does keyboard navigation work?** We use the `:focus-visible` pseudo-class. It draws a 2px ring around the focused element for keyboard users and stays hidden for mouse clicks.

**What are design tokens, and why not just use Tailwind's default blue?** CSS variables in `globals.css` hold our brand colours. Tailwind's blue classes read from them, so changing the values there rebrands the whole app.
