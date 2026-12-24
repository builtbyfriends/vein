// The address of each page. The shell draws the page itself, so these only have titles.
import { createRouter, screen } from "doomed";

const page = (path: string, title: string) => screen(path, { path, title: `${title} · Vein`, view: () => null });

export const Router = createRouter({
  screens: [
    page("/", "Inbox"),
    page("/tasks", "Tasks"),
    page("/tasks/:id", "Task"),
    page("/changes", "Changes"),
    page("/changes/:id", "Change"),
    page("/code/:repo", "Code"),
    page("/agents", "Agents"),
  ],
});
