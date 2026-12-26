## Memory Vault

Vault root: /mnt/c/Users/Danny/Documents/COMPUTER SCIENCE/CHAMBA/Gizlo/gvault

General project context: `01-Projects/PROGRAMADOR-X/POMOCHAN/pomochan_context.md`
Read it at the start of every conversation so you know what the project does and everything general about it.

Project architecture: `01-Projects/PROGRAMADOR-X/POMOCHAN/architecture/`
Read its files when you need something more specific about the project.

---

# Pomochan, a cute Japanese style desktop Pomodoro app built in Rust that pops up a character over every window at break time

## Project Boundaries

**Never:**
- Write comments when writing code
- Use hyphens (-), em dashes (—), colons (:) or semicolons (;) when writing text
- Run `git commit` or `git push`, the developer does that manually

**Always:**
- Don't change anything I didn't ask you to change
- Explicitly state all assumptions used in the response
- When making claims, distinguish clearly between Verifiable evidence (cite sources when possible) and Architectural reasoning
- If my request is ambiguous, ask one clarifying question before doing anything
- When writing templates in vault notes, use triple-backtick code blocks, never 4-space indentation

## Main window design rule

Apply this rule to every main window visual, including mockups and Impeccable work.

Design first at the minimum size of 360 × 500 px. Refine the layout at the default size of 420 × 600 px. Support resizing up to the maximum size of 600 × 800 px.

Check all three sizes and allow width and height to vary independently within these limits. Keep essential controls reachable and prevent clipping, overlap and horizontal scrolling.
