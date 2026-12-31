import { Pipe, PipeTransform } from '@angular/core';
import { Marked } from 'marked';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    // Remote images could leak what is on screen, and raw HTML is never expected.
    image: ({ text }) => escape(text),
    html: ({ text }) => escape(text),
  },
});

/** Renders Markdown for [innerHTML], which Angular sanitises. */
@Pipe({ name: 'markdown', standalone: true })
export class MarkdownPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return marked.parse(value ?? '', { async: false });
  }
}
