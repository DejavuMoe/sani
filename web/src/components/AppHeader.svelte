<script lang="ts">
  import { tooltip } from '../lib/tooltip';
  import { t } from '../lib/i18n.svelte';
  import { isMac, mod } from '../lib/keys';
  import { network } from '../lib/network.svelte';
  import { prefs } from '../lib/prefs.svelte';
  import { router } from '../lib/router.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import Logo from './Logo.svelte';

  const themeIcon: Record<string, IconName> = { system: 'monitor', light: 'sun', dark: 'moon' };
  const themeName = $derived(t(`theme.${prefs.theme}`));

  let scrolled = $state(false);
</script>

<svelte:window onscroll={() => (scrolled = scrollY > 4)} />

<header class={['top', scrolled && 'scrolled']}>
  <div class="inner">
    <a class="brand" href="/admin/" onclick={router.link}>
      <Logo />
    </a>
    <nav class="tools" aria-label={t('menu.label')}>
      {#if !network.online}
        <span class="offline" role="status" use:tooltip={t('net.offlineHint')}>
          <Icon name="offline" size={14} />{t('net.offline')}
        </span>
      {/if}
      <button
        class="tool"
        use:tooltip={`${t('palette.title')} (${mod} K)`}
        aria-label={t('palette.title')}
        aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
        aria-haspopup="dialog"
        onclick={() => (ui.palette = true)}
      >
        <Icon name="command" />
      </button>
      <button class="tool hide-touch" use:tooltip={`${t('menu.shortcuts')} (?)`} aria-label={t('menu.shortcuts')} onclick={() => (ui.shortcuts = true)}>
        <Icon name="keyboard" />
      </button>
      <button
        class="tool"
        use:tooltip={`${t('menu.theme')}: ${themeName}`}
        aria-label="{t('menu.theme')}: {themeName}"
        onclick={() => prefs.cycleTheme()}
      >
        <Icon name={themeIcon[prefs.theme]} />
      </button>
      <a
        class={['tool', router.current.name === 'settings' && 'on']}
        href="/admin/settings"
        onclick={router.link}
        use:tooltip={t('menu.settings')}
        aria-label={t('menu.settings')}
        aria-current={router.current.name === 'settings' ? 'page' : undefined}
      >
        <Icon name="sliders" />
      </a>
    </nav>
  </div>
</header>

<style>
  .top {
    position: sticky;
    z-index: 20;
    top: 0;
    background: var(--bg);
    box-shadow: var(--hair-shadow);
    /* The header stays put while the page under it changes. */
    view-transition-name: app-header;
  }

  .top.scrolled {
    --hbb: var(--line);
  }

  .inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: min(100%, calc(var(--page) + 2 * var(--gutter)));
    height: 56px;
    margin: 0 auto;
    padding: 0 var(--gutter);
  }

  .brand {
    display: inline-flex;
    margin-left: -4px;
    padding: 4px;
    border-radius: var(--radius);
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-right: -6px;
  }

  .offline {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    margin-right: 6px;
    padding: 0 10px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--warning);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
  }

  .tool {
    display: grid;
    width: 34px;
    height: 34px;
    place-items: center;
    border-radius: var(--radius);
    color: var(--text-3);
    transition:
      background-color var(--fast) var(--ease),
      color var(--fast) var(--ease);
  }

  .tool:hover,
  .tool.on {
    background: var(--surface-2);
    color: var(--text);
  }

  @media (hover: none) {
    .hide-touch {
      display: none;
    }
  }

  /* Fingers need the full 44px; the icons keep their size. */
  @media (pointer: coarse) {
    .tools {
      gap: 0;
    }

    .tool {
      width: 44px;
      height: 44px;
    }
  }
</style>
