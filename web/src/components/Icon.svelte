<script lang="ts" module>
  // A 16px grid, 1.5px strokes, round joins. Every glyph is plain path data so
  // it renders crisply at 14, 16 and 20px without an icon font or library.
  const circle = (cx: number, cy: number, r: number) =>
    `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const rect = (x: number, y: number, w: number, h: number, r: number) =>
    `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

  const icons = {
    chevronLeft: ['M9.5 4.5 6 8l3.5 3.5'],
    tag: ['M2.5 2.5h5l6 6-5 5-6-6z', circle(5.25, 5.25, .65)],
    link: [
      'M6.9 9.1l2.2-2.2',
      'M7.4 4.6l1-1a3 3 0 0 1 4.2 4.2l-1 1',
      'M8.6 11.4l-1 1a3 3 0 0 1-4.2-4.2l1-1',
    ],
    copy: ['M6 5.5h6a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z', 'M3 10V3a1 1 0 0 1 1-1h6'],
    check: ['M3.25 8.4l3.1 3.1 6.4-6.9'],
    x: ['M4.5 4.5l7 7', 'M11.5 4.5l-7 7'],
    plus: ['M8 3.25v9.5', 'M3.25 8h9.5'],
    search: [circle(7.25, 7.25, 4.5), 'M10.6 10.6l2.9 2.9'],
    open: ['M9 2.5h4.5V7', 'M13 3 7.5 8.5', 'M6 3H3.5a1 1 0 0 0-1 1v8.5a1 1 0 0 0 1 1H12a1 1 0 0 0 1-1V10'],
    qr: [
      rect(2.25, 2.25, 4.5, 4.5, 1),
      rect(9.25, 2.25, 4.5, 4.5, 1),
      rect(2.25, 9.25, 4.5, 4.5, 1),
      'M9.5 9.5h1.75v1.75',
      'M13.5 9.5v.01',
      'M13.5 13.5h-2.25v-.75',
      'M9.5 13.5v.01',
    ],
    edit: ['M10.2 3.3l2.5 2.5', 'M3 13l.6-2.9 7.3-7.3a1.2 1.2 0 0 1 1.7 0l.6.6a1.2 1.2 0 0 1 0 1.7L5.9 12.4z'],
    trash: [
      'M2.75 4.25h10.5',
      'M6.25 4.25v-1.5h3.5v1.5',
      'M4.25 4.25l.55 8.25a1.25 1.25 0 0 0 1.25 1.25h3.9a1.25 1.25 0 0 0 1.25-1.25l.55-8.25',
    ],
    sliders: ['M2.75 5h5.25', 'M11.5 5h1.75', 'M2.75 11h1.75', 'M8 11h5.25', circle(9.75, 5, 1.75), circle(6.25, 11, 1.75)],
    sun: [
      circle(8, 8, 2.75),
      'M8 1.75v1.25',
      'M8 13v1.25',
      'M1.75 8H3',
      'M13 8h1.25',
      'M3.6 3.6l.9.9',
      'M11.5 11.5l.9.9',
      'M3.6 12.4l.9-.9',
      'M11.5 4.5l.9-.9',
    ],
    moon: ['M13.25 9.75A5.5 5.5 0 1 1 6.25 2.75a4.4 4.4 0 0 0 7 7z'],
    monitor: [rect(1.75, 2.75, 12.5, 8.5, 1.75), 'M5.75 13.75h4.5'],
    chevronDown: ['M4.5 6.25L8 9.75l3.5-3.5'],
    chevronRight: ['M6.25 4.5L9.75 8l-3.5 3.5'],
    arrowLeft: ['M12.75 8H3.5', 'M7.25 4.25L3.5 8l3.75 3.75'],
    clock: [circle(8, 8, 5.75), 'M8 5.25V8l1.9 1.2'],
    refresh: ['M13.2 8.6A5.25 5.25 0 1 1 11.8 4.4', 'M13.25 2.75v3h-3'],
    key: [circle(5.5, 10.5, 2.75), 'M7.45 8.55l5.3-5.3', 'M10.75 5.25l1.75 1.75'],
    download: ['M8 2.75v7.5', 'M4.75 7.25L8 10.5l3.25-3.25', 'M2.75 13.25h10.5'],
    upload: ['M8 10.5V3', 'M4.75 6.25L8 3l3.25 3.25', 'M2.75 13.25h10.5'],
    logout: ['M9.25 2.75H5a2.25 2.25 0 0 0-2.25 2.25v6A2.25 2.25 0 0 0 5 13.25h4.25', 'M6.75 8h6.75', 'M10.75 5.25L13.5 8l-2.75 2.75'],
    pause: ['M5.75 4.25v7.5', 'M10.25 4.25v7.5'],
    power: ['M8 2.25v5', 'M4.7 4.4a5.25 5.25 0 1 0 6.6 0'],
    gauge: ['M2.75 11.75a5.25 5.25 0 1 1 10.5 0', 'M8 11.75l2.4-3.1'],
    more: ['M3.5 8h.01', 'M8 8h.01', 'M12.5 8h.01'],
    enter: ['M13 3.5v4A1.5 1.5 0 0 1 11.5 9H3', 'M6 6 3 9l3 3'],
    undo: ['M5.75 3.75l-2.5 2.5 2.5 2.5', 'M3.25 6.25h6.5a3.25 3.25 0 0 1 0 6.5H7.25'],
    keyboard: ['M3 4h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z', 'M4.5 6.5h.01m3.49 0h.01m3.49 0h.01M5 9.5h6'],
    globe: [circle(8, 8, 5.75), 'M2.25 8h11.5', 'M8 2.25c1.55 1.6 2.35 3.5 2.35 5.75S9.55 12.15 8 13.75C6.45 12.15 5.65 10.25 5.65 8S6.45 3.85 8 2.25z'],
    alert: [circle(8, 8, 5.75), 'M8 5.25v3.25', 'M8 10.75v.01'],
    bookmark: ['M4.25 2.75h7.5v10.5L8 10.5l-3.75 2.75z'],
    phone: [rect(4.25, 1.75, 7.5, 12.5, 1.75), 'M7.25 11.75h1.5'],
    terminal: ['M3.25 4.75L6.5 8l-3.25 3.25', 'M8.5 11.25h4.25'],
    lock: [rect(3.25, 7.25, 9.5, 6.5, 1.5), 'M5.25 7.25v-1.5a2.75 2.75 0 0 1 5.5 0v1.5'],
  eye: ['M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8z', circle(8, 8, 1.75)],
  eyeOff: ['M2.5 2.5l11 11', 'M6.6 4a5.7 5.7 0 0 1 1.4-.25C12 3.75 14.25 8 14.25 8a10 10 0 0 1-1.6 2.1M10.5 11.6a5.6 5.6 0 0 1-2.5.65C4 12.25 1.75 8 1.75 8a10.4 10.4 0 0 1 2.4-2.9', 'M6.8 6.8a1.75 1.75 0 0 0 2.4 2.4'],
    file: ['M9 1.75H4.75A2 2 0 0 0 2.75 3.75v8.5a2 2 0 0 0 2 2h6.5a2 2 0 0 0 2-2V6z', 'M9 1.75V6h4.25'],
    text: ['M2.75 3.75h10.5', 'M2.75 6.6h10.5', 'M2.75 9.4h10.5', 'M2.75 12.25h6.25'],
    sort: ['M5.25 3.25v9.5', 'M2.75 10.25l2.5 2.5 2.5-2.5', 'M10.75 12.75v-9.5', 'M8.25 5.75l2.5-2.5 2.5 2.5'],
    dot: ['M8 8h.01'],
    select: [rect(2.75, 2.75, 10.5, 10.5, 2.25), 'M5.6 8.1l1.7 1.7 3.1-3.4'],
    command: ['M6 6V4.25A1.75 1.75 0 1 0 4.25 6H11.75A1.75 1.75 0 1 0 10 4.25V11.75A1.75 1.75 0 1 0 11.75 10H4.25A1.75 1.75 0 1 0 6 11.75Z'],
    offline: ['M2.5 2.5l11 11', 'M1.75 5.25a9 9 0 0 1 12.5 0', 'M3.75 7.5a6 6 0 0 1 8.5 0', 'M5.75 9.75a3.2 3.2 0 0 1 4.5 0', 'M8 12.25h.01'],
  } satisfies Record<string, string[]>;

  export type IconName = keyof typeof icons;
</script>

<script lang="ts">
  import type { ClassValue } from 'svelte/elements';

  let {
    name,
    size = 16,
    stroke = 1.5,
    class: cls = '',
  }: { name: IconName; size?: number; stroke?: number; class?: ClassValue } = $props();
</script>

<svg
  class={['icon', cls]}
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width={name === 'more' || name === 'dot' ? 2.25 : stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#each icons[name] as d, i (i)}
    <path {d} />
  {/each}
</svg>

<style>
  .icon {
    flex: none;
  }
</style>
