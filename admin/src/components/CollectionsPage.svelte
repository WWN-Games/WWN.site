<script lang="ts">
  import { onMount } from "svelte";
  import { fullCost } from "../../../src/lib/card-stats";
  import { foldSearch } from "../../../src/lib/utils";
  import { COLLECTION_META, isCardCollection } from "../../shared/collections";
  import { supportsDragOrder } from "../../shared/order";
  import {
    type AskConfirm,
    type Bootstrap,
    type CollectionItem,
    isCard,
    isFaction,
    isSection,
    isTag,
    type NewsItem,
    type RatingEntry,
    type ToastFn,
  } from "../../shared/types";
  import { api, errorMessage } from "../lib/api";
  import { assetUrl, formatCount } from "../lib/format";
  import CardThumb from "./CardThumb.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    name: string;
    bootstrap: Bootstrap;
    navigate: (path: string) => void;
    toast: ToastFn;
    askConfirm: AskConfirm;
    refresh: () => void;
  }

  const { name, bootstrap, navigate, toast, askConfirm, refresh }: Props = $props();

  const info = $derived(COLLECTION_META[name as keyof typeof COLLECTION_META] ?? COLLECTION_META.units);
  const isCards = $derived(isCardCollection(name));
  const isReadOnly = $derived(name === "ratings");

  let items = $state<CollectionItem[]>([]);
  let loading = $state(true);
  let error = $state("");
  let search = $state("");
  let factionFilter = $state("all");
  let statusFilter = $state("all");
  let dragId = $state<string | null>(null);
  let dragOverId = $state<string | null>(null);
  let reordering = $state(false);

  const factionById = $derived(new Map(bootstrap.factions.map((faction) => [faction.id, faction])));
  const tagById = $derived(new Map(bootstrap.tags.map((tag) => [tag.id, tag])));

  const query = $derived(foldSearch(search.trim()));
  const canReorder = $derived(supportsDragOrder(name) && !query && !isReadOnly);

  function labelOf(item: CollectionItem): string {
    const id = item.id;
    if ("name" in item) return item.name.ru || item.name.en || id;
    if ("title" in item) return item.title.ru || item.title.en || id;
    if ("caption" in item) return item.caption?.ru || item.caption?.en || id;
    if ("nickname" in item) return item.nickname || id;
    return id;
  }

  function galleryImage(item: CollectionItem): string {
    return "image" in item && typeof item.image === "string" ? item.image : "";
  }

  const filtered = $derived.by(() => {
    const list = items.filter((item) => {
      if (isCards) {
        if (!isCard(item)) return false;
        const card = item;
        if (factionFilter !== "all" && card.faction !== factionFilter) return false;
        if (statusFilter === "draft" && !card.draft) return false;
        if (statusFilter === "new" && !card.new) return false;
        if (statusFilter === "published" && card.draft) return false;
        if (query) {
          const haystack = foldSearch(
            [
              card.id,
              card.name.ru,
              card.name.en,
              card.desc.ru,
              card.desc.en,
              factionById.get(card.faction)?.name.ru ?? "",
              ...card.tags.map((id) => tagById.get(id)?.name.ru ?? id),
            ].join(" "),
          );
          if (!haystack.includes(query)) return false;
        }
        return true;
      }
      if (
        name === "maps" ||
        name === "gallery" ||
        name === "videos" ||
        name === "feats" ||
        name === "news" ||
        name === "ratings"
      ) {
        if (query && !foldSearch(JSON.stringify(item)).includes(query)) {
          return false;
        }
        return true;
      }
      if (name === "tags") {
        if (!isTag(item)) return false;
        if (query && !foldSearch(`${item.id} ${item.name.ru} ${item.name.en}`).includes(query)) return false;
        return true;
      }
      if (name === "factions") {
        if (!isFaction(item)) return false;
        if (query && !`${item.id} ${item.name.ru} ${item.name.en} ${item.lore}`.toLowerCase().includes(query)) return false;
        return true;
      }
      if (!isSection(item)) return false;
      if (query && !`${item.id} ${item.title.ru} ${item.title.en}`.toLowerCase().includes(query)) return false;
      return true;
    });

    return list.toSorted((a, b) => {
      if (isFaction(a) && isFaction(b)) return a.order - b.order;
      if (isSection(a) && isSection(b)) return a.order - b.order;
      const dateA = "date" in a ? a.date : undefined;
      const dateB = "date" in b ? b.date : undefined;
      if (name === "news" && dateA && dateB) {
        return (
          dateB.localeCompare(dateA) ||
          (("order" in a ? a.order : 0) - ("order" in b ? b.order : 0)) ||
          labelOf(a).localeCompare(labelOf(b), "ru")
        );
      }
      if (name === "ratings" && "rating" in a && "rating" in b) {
        return b.rating - a.rating || labelOf(a).localeCompare(labelOf(b), "ru");
      }
      if (
        (name === "maps" || name === "gallery" || name === "videos" || name === "feats") &&
        "order" in a &&
        "order" in b
      ) {
        return a.order - b.order || labelOf(a).localeCompare(labelOf(b), "ru");
      }
      return labelOf(a).localeCompare(labelOf(b), "ru");
    });
  });

  async function load(): Promise<void> {
    loading = true;
    try {
      const response = await api.get<{ items: CollectionItem[] }>(`/api/collections/${name}`);
      items = response.items;
      error = "";
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }

  async function remove(item: CollectionItem): Promise<void> {
    const isTagDeletion = name === "tags";
    const ok = await askConfirm({
      title: `Удалить ${info.singular}?`,
      message: isTagDeletion
        ? `Тег «${labelOf(item)}» будет удалён и убран из всех карточек. Это действие нельзя отменить без Git.`
        : `Запись «${labelOf(item)}» будет удалена из ${name}.json.`,
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/api/collections/${name}/${encodeURIComponent(item.id)}`);
      toast(isTagDeletion ? `Тег «${item.id}» удалён и убран из всех карточек` : `Запись «${item.id}» удалена`);
      await load();
      refresh();
    } catch (cause) {
      toast(errorMessage(cause), "error");
    }
  }

  function resetFilters(): void {
    search = "";
    factionFilter = "all";
    statusFilter = "all";
  }

  function resetDrag(): void {
    dragId = null;
    dragOverId = null;
  }

  function onDragStart(event: DragEvent, item: CollectionItem): void {
    if (!canReorder || reordering) {
      event.preventDefault();
      return;
    }
    dragId = item.id;
    dragOverId = item.id;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", item.id);
    }
  }

  function onDragOver(event: DragEvent, item: CollectionItem): void {
    if (!canReorder || !dragId || dragId === item.id) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    dragOverId = item.id;
  }

  function onDragLeave(item: CollectionItem): void {
    if (dragOverId === item.id) dragOverId = null;
  }

  function onDrop(event: DragEvent, item: CollectionItem): void {
    if (!canReorder || !dragId) {
      resetDrag();
      return;
    }
    event.preventDefault();
    const sourceId = dragId;
    resetDrag();
    if (sourceId === item.id) return;
    const ids = filtered.map((entry) => entry.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(item.id);
    if (from < 0 || to < 0) return;
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    void reorder(ids);
  }

  function onDragEnd(): void {
    resetDrag();
  }

  async function reorder(ids: string[]): Promise<void> {
    if (reordering) return;
    reordering = true;
    try {
      const result = await api.post<{ items: CollectionItem[] }>(
        `/api/collections/${name}/reorder`,
        { ids },
      );
      items = result.items;
      toast("Порядок сохранён");
      refresh();
    } catch (cause) {
      toast(errorMessage(cause), "error");
    } finally {
      reordering = false;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<div class="page-head">
  <div>
    <div class="eyebrow">База данных</div>
    <h1>{info.title}</h1>
  </div>
  {#if !isReadOnly}
    <div class="page-head__actions">
      <button class="btn btn--cyan btn--xs" type="button" onclick={() => navigate(`/collections/${name}/new`)}>
        <Icon name="plus" size={15} />
        {info.newLabel}
      </button>
    </div>
  {/if}
</div>

{#if isReadOnly}
  <div class="warning" style="margin-bottom: 16px">
    <Icon name="warning" size={15} />
    <span>Рейтинг обновляется автоматически из Google Sheets; ручное редактирование отключено.</span>
  </div>
{/if}

{#if error}
  <div class="error-box" style="margin-bottom: 16px">{error}</div>
{/if}

<section class="panel">
  <div class="toolbar">
    <div class="search">
      <Icon name="search" size={15} />
      <input bind:value={search} type="search" placeholder="Поиск по id, названию, описанию…" />
    </div>

    {#if isCards}
      <div class="field">
        <select bind:value={factionFilter} aria-label="Фракция">
          <option value="all">Все фракции</option>
          {#each bootstrap.factions as faction}
            <option value={faction.id}>{faction.name.ru}</option>
          {/each}
        </select>
      </div>
      <div class="field">
        <select bind:value={statusFilter} aria-label="Статус">
          <option value="all">Любой статус</option>
          <option value="published">Опубликованные</option>
          <option value="draft">Черновики</option>
          <option value="new">Новые</option>
        </select>
      </div>
    {/if}

    <span class="toolbar__spacer"></span>
    <span class="badge">{formatCount(filtered.length)} из {formatCount(items.length)}</span>
    {#if search || factionFilter !== "all" || statusFilter !== "all"}
      <button class="btn btn--ghost btn--xs" type="button" onclick={resetFilters}>Сбросить</button>
    {/if}
    <button class="icon-btn" type="button" title="Обновить" onclick={load}>
      <Icon name="refresh" size={16} />
    </button>
  </div>

  {#if canReorder}
    <p class="reorder-hint">Перетаскивайте строки за <b>⋮⋮</b>, чтобы изменить порядок.</p>
  {/if}

  {#if loading}
    <div class="loading" style="min-height: 240px"><span class="spinner"></span>Читаю данные…</div>
  {:else if filtered.length === 0}
    <div class="empty">
      <div class="empty__icon"><Icon name={isCards ? "cube" : name === "factions" ? "shield" : name === "tags" ? "tag" : "layers"} size={24} /></div>
      <h2>{items.length === 0 ? "Здесь пока пусто" : "Ничего не найдено"}</h2>
      <p>{items.length === 0 ? `Создайте первый ${info.singular}.` : "Измените фильтры или поиск."}</p>
      {#if !isReadOnly}
        <button class="btn btn--cyan btn--xs" type="button" onclick={() => navigate(`/collections/${name}/new`)}>
          <Icon name="plus" size={15} /> {info.newLabel}
        </button>
      {/if}
    </div>
  {:else if isCards}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th></th>
            <th>Название</th>
            <th>Фракция</th>
            <th>Теги</th>
            <th>Статы</th>
            <th>Статус</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {#if isCard(item)}
            {const card = $derived(item)}
            <tr class="is-clickable" onclick={() => navigate(`/collections/${name}/${card.id}`)}>
              <td><CardThumb id={card.id} image={card.image} name={card.name.ru} /></td>
              <td>
                <div class="table__title">
                  <b>{card.name.ru}</b>
                  <small>{card.id}</small>
                </div>
              </td>
              <td>{factionById.get(card.faction)?.name.ru ?? card.faction}</td>
              <td>
                {#each card.tags.slice(0, 3) as tag}
                  <span class="badge">{tagById.get(tag)?.name.ru ?? tag}</span>
                {/each}
                {#if card.tags.length > 3}<span class="badge">+{card.tags.length - 3}</span>{/if}
              </td>
              <td>
                <span class="badge">полная {fullCost(card.cost, card.energy)}</span>
                <span class="badge">hp {card.hp}</span>
                {#if card.weapons?.length}<span class="badge">оружие {card.weapons.length}</span>{/if}
              </td>
              <td>
                {#if card.draft}<span class="badge badge--warn">черновик</span>{/if}
                {#if card.new}<span class="badge badge--cyan">новое</span>{/if}
                {#if !card.draft && !card.new}<span class="badge badge--ok">ок</span>{/if}
              </td>
              <td>
                <div class="table__actions">
                  <a class="icon-btn" href={`#/collections/${name}/${card.id}`} title="Редактировать" onclick={(event) => event.stopPropagation()}>
                    <Icon name="edit" size={15} />
                  </a>
                  <button class="icon-btn icon-btn--danger" type="button" title="Удалить" onclick={(event) => { event.stopPropagation(); remove(card); }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </td>
            </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  {:else if name === "factions"}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th></th>
            <th>Фракция</th>
            <th>Порядок</th>
            <th>Лор</th>
            <th>Подфракция</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {#if isFaction(item)}
            {const faction = $derived(item)}
            <tr
              class={["is-clickable", {
                "is-dragging": dragId === faction.id,
                "is-drag-over": dragOverId === faction.id && dragId !== faction.id,
              }]}
              draggable={canReorder}
              ondragstart={(event) => onDragStart(event, faction)}
              ondragover={(event) => onDragOver(event, faction)}
              ondragleave={() => onDragLeave(faction)}
              ondrop={(event) => onDrop(event, faction)}
              ondragend={onDragEnd}
              onclick={() => navigate(`/collections/factions/${faction.id}`)}
            >
              <td>
                <div class="drag-cell">
                  {#if canReorder}<span class="drag-handle" title="Перетащите, чтобы изменить порядок">⋮⋮</span>{/if}
                  {#if faction.emblem}
                    <img class="table__thumb" src={assetUrl(faction.emblem)} alt="" loading="lazy" />
                  {:else}
                    <span class="thumb-fallback">{(faction.name.ru || faction.id).slice(0, 2)}</span>
                  {/if}
                </div>
              </td>
              <td>
                <div class="table__title">
                  <b><span style={`color:${faction.color}`}>●</span> {faction.name.ru}</b>
                  <small>{faction.id}</small>
                </div>
              </td>
              <td>{faction.order}</td>
              <td><span class="badge">{faction.lore}</span></td>
              <td>{faction.subfaction ? "да" : "—"}</td>
              <td>
                <div class="table__actions">
                  <a class="icon-btn" href={`#/collections/factions/${faction.id}`} title="Редактировать" onclick={(event) => event.stopPropagation()}>
                    <Icon name="edit" size={15} />
                  </a>
                  <button class="icon-btn icon-btn--danger" type="button" title="Удалить" onclick={(event) => { event.stopPropagation(); remove(faction); }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </td>
            </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  {:else if name === "tags"}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Тег</th>
            <th>ID</th>
            <th>Группа</th>
            <th>Использований</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {#if isTag(item)}
            {const tag = $derived(item)}
            <tr class="is-clickable" onclick={() => navigate(`/collections/tags/${tag.id}`)}>
              <td><b>{tag.name.ru}</b> <span class="badge">{tag.name.en}</span></td>
              <td><code>{tag.id}</code></td>
              <td><span class="badge">{tag.group}</span></td>
              <td>—</td>
              <td>
                <div class="table__actions">
                  <a class="icon-btn" href={`#/collections/tags/${tag.id}`} title="Редактировать" onclick={(event) => event.stopPropagation()}>
                    <Icon name="edit" size={15} />
                  </a>
                  <button class="icon-btn icon-btn--danger" type="button" title="Удалить" onclick={(event) => { event.stopPropagation(); remove(tag); }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </td>
            </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  {:else if name === "news"}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Дата</th>
            <th>Заголовок</th>
            <th>Тег</th>
            <th>Главная</th>
            <th>Статус</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {const news = $derived(item as NewsItem)}
            <tr class="is-clickable" onclick={() => navigate(`/collections/news/${news.id}`)}>
              <td>{news.date}</td>
              <td>
                <div class="table__title">
                  <b>{news.title.ru || news.title.en}</b>
                  <small>{news.id}</small>
                </div>
              </td>
              <td><span class="badge">{news.tag}</span></td>
              <td>{news.featured ? "да" : "—"}</td>
              <td>
                {#if news.draft}
                  <span class="badge badge--warn">черновик</span>
                {:else}
                  <span class="badge badge--ok">опубликовано</span>
                {/if}
              </td>
              <td>
                <div class="table__actions">
                  <a class="icon-btn" href={`#/collections/news/${news.id}`} title="Редактировать" onclick={(event) => event.stopPropagation()}>
                    <Icon name="edit" size={15} />
                  </a>
                  <button class="icon-btn icon-btn--danger" type="button" title="Удалить" onclick={(event) => { event.stopPropagation(); remove(news); }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if name === "ratings"}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Ник</th>
            <th>ID</th>
            <th>Рейтинг</th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {const entry = $derived(item as RatingEntry)}
            <tr>
              <td><b>{entry.nickname}</b></td>
              <td><code>{entry.id}</code></td>
              <td><span class="badge badge--cyan">{entry.rating}</span></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if name === "maps" || name === "gallery" || name === "videos" || name === "feats"}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            {#if name === "gallery"}<th>Скриншот</th>{/if}
            <th>Название</th>
            <th>ID</th>
            <th>Порядок</th>
            <th>Статус</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {const order = $derived("order" in item ? item.order : 0)}
            {const isNewItem = $derived("new" in item && item.new)}
            {const shot = $derived(name === "gallery" ? galleryImage(item) : "")}
            <tr
              class={["is-clickable", {
                "is-dragging": dragId === item.id,
                "is-drag-over": dragOverId === item.id && dragId !== item.id,
              }]}
              draggable={canReorder}
              ondragstart={(event) => onDragStart(event, item)}
              ondragover={(event) => onDragOver(event, item)}
              ondragleave={() => onDragLeave(item)}
              ondrop={(event) => onDrop(event, item)}
              ondragend={onDragEnd}
              onclick={() => navigate(`/collections/${name}/${item.id}`)}
            >
              {#if name === "gallery"}
                <td>
                  {#if shot}
                    <img
                      class="table__thumb table__thumb--wide"
                      src={assetUrl(shot)}
                      alt=""
                      width="84"
                      height="48"
                      loading="lazy"
                      decoding="async"
                    />
                  {:else}
                    <span class="thumb-fallback table__thumb--wide">—</span>
                  {/if}
                </td>
              {/if}
              <td>
                {#if canReorder}<span class="drag-handle" title="Перетащите, чтобы изменить порядок">⋮⋮</span>{/if}
                <b>{labelOf(item)}</b>
              </td>
              <td><code>{item.id}</code></td>
              <td>{order}</td>
              <td>
                {#if isNewItem}
                  <span class="badge badge--cyan">новинка</span>
                {:else}
                  <span class="badge badge--ok">ок</span>
                {/if}
              </td>
              <td>
                <div class="table__actions">
                  <a class="icon-btn" href={`#/collections/${name}/${item.id}`} title="Редактировать" onclick={(event) => event.stopPropagation()}>
                    <Icon name="edit" size={15} />
                  </a>
                  <button class="icon-btn icon-btn--danger" type="button" title="Удалить" onclick={(event) => { event.stopPropagation(); remove(item); }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Раздел</th>
            <th>ID</th>
            <th>Иконка</th>
            <th>Порядок</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as item (item.id)}
            {#if isSection(item)}
            {const section = $derived(item)}
            <tr
              class={["is-clickable", {
                "is-dragging": dragId === section.id,
                "is-drag-over": dragOverId === section.id && dragId !== section.id,
              }]}
              draggable={canReorder}
              ondragstart={(event) => onDragStart(event, section)}
              ondragover={(event) => onDragOver(event, section)}
              ondragleave={() => onDragLeave(section)}
              ondrop={(event) => onDrop(event, section)}
              ondragend={onDragEnd}
              onclick={() => navigate(`/collections/sections/${section.id}`)}
            >
              <td>
                <div class="drag-cell">
                  {#if canReorder}<span class="drag-handle" title="Перетащите, чтобы изменить порядок">⋮⋮</span>{/if}
                  <div class="table__title">
                    <b>{section.title.ru}</b>
                    <small>{section.desc.ru}</small>
                  </div>
                </div>
              </td>
              <td><code>{section.id}</code></td>
              <td><span class="badge">{section.icon}</span></td>
              <td>{section.order}</td>
              <td>
                <div class="table__actions">
                  <a class="icon-btn" href={`#/collections/sections/${section.id}`} title="Редактировать" onclick={(event) => event.stopPropagation()}>
                    <Icon name="edit" size={15} />
                  </a>
                  <button class="icon-btn icon-btn--danger" type="button" title="Удалить" onclick={(event) => { event.stopPropagation(); remove(section); }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </td>
            </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
