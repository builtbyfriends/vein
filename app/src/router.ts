// The address of each page. The shell draws the page itself, so these only have titles.
import { createRouter, screen } from "doomed";

const page = (path: string, title: string) => screen(path, { path, title: `${title} · Vein`, view: () => null });

export const Router = createRouter({
  screens: [
    page("/", "Inbox"),
    page("/tasks", "Tasks"),
    page("/tasks/:id", "Task"),
    page("/changes", "Reviews"),
    page("/changes/:id", "Review"),
    page("/changes/:id/guide", "Review"),
    page("/changes/:id/diff", "Review"),
    page("/code/:repo", "Code"),
    page("/agents", "Agents"),
  ],
});
