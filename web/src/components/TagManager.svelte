<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { ApiError, type Tag, type TagColor } from '../lib/api';
  import { errorText, t } from '../lib/i18n.svelte';
  import { links } from '../lib/links.svelte';
  import { tagKey, tagHex, TAG_NAME_LIMIT } from '../lib/tags';
  import Button from './Button.svelte';
  import ColorEditor from './ColorEditor.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Segmented from './Segmented.svelte';
  import TagBadge from './TagBadge.svelte';

  type TagModal =
    | { kind: 'none' }
    | { kind: 'edit'; tag: Tag; busy: boolean; error: string }
    | { kind: 'delete'; tag: Tag; busy: boolean; error: string };

  const id = $props.id();
  let query = $state(''), unused = $state(false);
  let modal = $state<TagModal>({ kind: 'none' });
  let name = $state(''), color = $state<TagColor>('#0090ff'), colorValid = $state(true);
  let search = $state<HTMLInputElement>(), nameInput = $state<HTMLInputElement>();
  let returnTo: HTMLElement | null = null;
  const rows = $derived(links.tags.filter(tag => (!unused || tag.count === 0) && tagKey(tag.name).includes(tagKey(query))));
  const editingTag = $derived(modal.kind === 'edit' ? modal.tag : null);
  const deletingTag = $derived(modal.kind === 'delete' ? modal.tag : null);
  const busy = $derived(modal.kind !== 'none' && modal.busy);
  const modalError = $derived(modal.kind !== 'none' ? modal.error : '');
  const duplicate = $derived(links.tags.some(tag => tag.id !== editingTag?.id && tagKey(tag.name) === tagKey(name)));
  const tooLong = $derived([...name.trim().normalize('NFC')].length > TAG_NAME_LIMIT);
  const valid = $derived(!!name.trim() && !tooLong && !duplicate && colorValid);
  $effect(() => {
    if (links.managingTags) {
      untrack(() => {
        query = '';
        unused = false;
        void links.refreshTags();
        void tick().then(() => search?.focus());
      });
    }
  });

  async function closeChild() {
    modal = { kind: 'none' };
    await tick(); returnTo?.focus();
  }
  async function edit(tag: Tag, target: HTMLElement) {
    returnTo = target;
    modal = { kind: 'edit', tag, busy: false, error: '' };
    name = tag.name;
    color = tagHex(tag.color) as TagColor;
    colorValid = true;
    await tick(); nameInput?.focus();
  }
  function promptDelete(tag: Tag, target: HTMLElement) {
    returnTo = target;
    modal = { kind: 'delete', tag, busy: false, error: '' };
  }
  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (modal.kind !== 'edit' || !valid || modal.busy) return;
    const tag = modal.tag;
    modal = { kind: 'edit', tag, busy: true, error: '' };
    try {
      await links.editTag(tag.id, name, color);
      await closeChild();
    } catch (err) {
      modal = { kind: 'edit', tag, busy: false, error: errorText(err instanceof ApiError ? err.code : 'unknown') };
    }
  }
  async function remove() {
    if (modal.kind !== 'delete' || modal.busy) return;
    const tag = modal.tag;
    modal = { kind: 'delete', tag, busy: true, error: '' };
    try {
      await links.deleteTag(tag.id);
      modal = { kind: 'none' };
      await tick(); search?.focus();
    } catch (err) {
      modal = { kind: 'delete', tag, busy: false, error: errorText(err instanceof ApiError ? err.code : 'unknown') };
    }
  }
</script>

<Dialog bind:open={links.managingTags} title={t('tags.manage')} width={600} dismissible={modal.kind === 'none'}>
  <div class="tag-manager">
    <p class="hint">{t('tags.manageHint')}</p>
    <div class="tag-manager-tools">
      <label class="tag-manager-search"><Icon name="search" /><input bind:this={search} bind:value={query} placeholder={t('tags.searchExisting')} aria-label={t('tags.searchExisting')} /></label>
      <Segmented size="lg" label={t('tags.scope')} value={Number(unused)} onchange={v => unused = v === 1} options={[{value:0,label:t('tags.all')},{value:1,label:t('tags.unused')}]} />
    </div>
    <div class="tag-manager-caption"><span>{links.tagsFailed || !links.tagsLoaded ? '—' : t('tags.total', {n:rows.length})}</span><span>{t('tags.items')}</span></div>
    {#if links.tagsFailed || !links.tagsLoaded}
      <div class="state-notice" role="status"><span>{t(links.tagsFailed ? 'tags.loadFailed' : 'list.loading')}</span><Button size="sm" onclick={() => links.refreshTags()}>{t('act.retry')}</Button></div>
    {:else}
      <div class="tag-manager-rows">
        {#each rows as tag (tag.id)}
          <div class="tag-manager-row"><TagBadge {tag} /><span class="tag-manager-total">{tag.count}</span><Button size="sm" variant="ghost" icon="edit" aria-label={t('tags.editNamed',{name:tag.name})} onclick={e => edit(tag,e.currentTarget)} /><Button size="sm" variant="danger" icon="trash" aria-label={t('tags.deleteNamed',{name:tag.name})} onclick={e => promptDelete(tag, e.currentTarget)} /></div>
        {:else}<p class="tag-manager-empty">{t(query ? 'tags.noMatch' : unused ? 'tags.noUnused' : 'tags.empty')}</p>{/each}
      </div>
    {/if}
    <p class="hint tag-manager-foot">{t('tags.countHint')}</p>
  </div>
</Dialog>
<Dialog open={editingTag !== null} title={t('tags.edit')} dismissible={!busy} onclose={() => closeChild()}>
  {#if editingTag}
  <form class="tag-manager-edit" onsubmit={save} novalidate>
    <p class="hint">{t('tags.editHint')}</p>
    <label class="label" for={id}>{t('tags.name')}</label><input id={id} class="field" bind:this={nameInput} bind:value={name} disabled={busy} aria-invalid={duplicate || tooLong} />
    {#if duplicate || tooLong}<p class="error-text" role="alert">{t(duplicate ? 'err.tag_taken' : 'tags.tooLong')}</p>{/if}
    <ColorEditor bind:value={color} bind:valid={colorValid} disabled={busy} />
    {#if modalError}<p class="error-text" role="alert">{modalError}</p>{/if}
    <div class="dialog-actions"><Button disabled={busy} onclick={closeChild}>{t('act.cancel')}</Button><Button type="submit" variant="primary" loading={busy} disabled={!valid}>{t('act.save')}</Button></div>
  </form>
  {/if}
</Dialog>
<Dialog open={deletingTag !== null} title={t('tags.deleteTitle',{name:deletingTag?.name ?? ''})} dismissible={!busy} onclose={() => closeChild()}>
  <p class="dialog-copy">{t('tags.deleteHint',{n:deletingTag ? (links.tagById.get(deletingTag.id)?.count ?? deletingTag.count) : 0})}</p>
  <p class="dialog-copy hint">{t('tags.irreversible')}</p>
  {#if deletingTag && links.tag === deletingTag.id}<p class="dialog-copy hint">{t('tags.deleteFilterHint')}</p>{/if}
  {#if modalError}<p class="error-text dialog-copy" role="alert">{modalError}</p>{/if}
  <div class="dialog-actions"><Button disabled={busy} onclick={closeChild}>{t('act.cancel')}</Button><Button variant="danger" loading={busy} onclick={remove}>{t(modalError ? 'tags.retryDelete' : 'tags.delete')}</Button></div>
</Dialog>
