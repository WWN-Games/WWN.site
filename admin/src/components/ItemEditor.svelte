<script lang="ts">
  import { onMount } from "svelte";
  import { COLLECTION_META, isCardCollection } from "../../shared/collections";
  import { addMonthsIso, todayIso } from "../../shared/date";
  import type {
    AskConfirm,
    Bootstrap,
    Card,
    CollectionItem,
    Faction,
    FeatItem,
    GalleryItemData,
    MapItem,
    NewsItem,
    RatingEntry,
    Section,
    Tag,
    ToastFn,
    ValidationState,
    VideoItem,
  } from "../../shared/types";
  import { ApiError, api, errorMessage } from "../lib/api";
  import { dirty as dirtyStore } from "../lib/dirty.svelte";
  import CardForm from "./CardForm.svelte";
  import FactionForm from "./FactionForm.svelte";
  import FeatForm from "./FeatForm.svelte";
  import GalleryForm from "./GalleryForm.svelte";
  import Icon from "./Icon.svelte";
  import MapForm from "./MapForm.svelte";
  import NewsForm from "./NewsForm.svelte";
  import RatingForm from "./RatingForm.svelte";
  import SectionForm from "./SectionForm.svelte";
  import TagForm from "./TagForm.svelte";
  import VideoForm from "./VideoForm.svelte";

  interface Props {
    name: string;
    id?: string | undefined;
    bootstrap: Bootstrap;
    navigate: (path: string) => void;
    refresh: () => void;
    toast: ToastFn;
    askConfirm: AskConfirm;
  }

  const { name, id, bootstrap, navigate, refresh, toast, askConfirm }: Props = $props();

  const info = $derived(COLLECTION_META[name as keyof typeof COLLECTION_META] ?? COLLECTION_META.units);
  const isCards = $derived(isCardCollection(name));
  const isNew = $derived(!id);
  const isReadOnly = $derived(name === "ratings");

  let item = $state<CollectionItem | null>(null);
  let originalId = $state<string | undefined>(undefined);
  let loading = $state(true);
  let saving = $state(false);
  let error = $state("");
  let details = $state<string[]>([]);
  let initialSnapshot = $state("");

  const isDirty = $derived(item ? JSON.stringify(item) !== initialSnapshot : false);

  $effect(() => {
    dirtyStore.value = isDirty;
    return () => dirtyStore.value = false;
  });

  function createNew(): CollectionItem {
    const faction = bootstrap.factions[0]?.id ?? "";
    if (name === "units" || name === "buildings" || name === "misc") {
      return {
        id: "",
        name: { ru: "", en: "" },
        faction,
        desc: { ru: "", en: "" },
        tags: [],
        cost: 0,
        energy: 0,
        hp: 0,
        buildTime: 0,
        weapons: [],
        factories: [],
        transports: [],
        image: "",
        draft: false,
        new: true,
        newUntil: addMonthsIso(todayIso(), 2),
      };
    }
    if (name === "factions") {
      return {
        id: "",
        order: Math.max(0, ...bootstrap.factions.map((entry) => entry.order)) + 1,
        name: { ru: "", en: "" },
        color: "#38bdf8",
        emblem: "",
        lore: "",
        desc: { ru: "", en: "" },
      };
    }
    if (name === "tags") {
      return { id: "", name: { ru: "", en: "" }, group: "tier" };
    }
    if (name === "maps") {
      return {
        id: "",
        order: 0,
        name: { ru: "", en: "" },
        desc: { ru: "", en: "" },
        image: "",
        new: false,
      };
    }
    if (name === "gallery") {
      return {
        id: "",
        order: 0,
        image: "",
        caption: { ru: "", en: "" },
        wide: false,
      };
    }
    if (name === "videos") {
      return {
        id: "",
        order: 0,
        youtubeId: "",
        lang: "ru",
        title: { ru: "", en: "" },
        desc: { ru: "", en: "" },
        date: todayIso(),
      };
    }
    if (name === "feats") {
      return {
        id: "",
        order: 0,
        name: { ru: "", en: "" },
        desc: { ru: "", en: "" },
        image: "",
        new: false,
        type: "unit",
        unitIds: [],
      };
    }
    if (name === "news") {
      return {
        id: "",
        date: todayIso(),
        tag: "news",
        title: { ru: "", en: "" },
        text: { ru: "", en: "" },
        featured: false,
        draft: true,
        order: 0,
      };
    }
    if (name === "ratings") {
      return {
        id: "",
        nickname: "",
        rating: 0,
      };
    }
    return {
      id: "",
      icon: "book",
      order: Math.max(0, ...bootstrap.sections.map((entry) => entry.order)) + 1,
      title: { ru: "", en: "" },
      desc: { ru: "", en: "" },
    };
  }

  async function load(): Promise<void> {
    loading = true;
    try {
      if (id) {
        const response = await api.get<{ item: CollectionItem }>(
          `/api/collections/${name}/${encodeURIComponent(id)}`,
        );
        const loaded = structuredClone(response.item);
        if (name === "gallery") {
          const shot = loaded as GalleryItemData;
          if (!shot.caption) shot.caption = { ru: "", en: "" };
        }
        item = loaded;
        originalId = id;
      } else {
        item = createNew();
        originalId = undefined;
      }
      initialSnapshot = JSON.stringify(item);
      error = "";
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }

  async function save(): Promise<void> {
    if (!item || saving || isReadOnly) return;
    error = "";
    details = [];
    saving = true;
    try {
      const result = await api.post<{ item: CollectionItem; validation: ValidationState }>(
        `/api/collections/${name}`,
        { item, originalId },
      );
      const changedPath = result.item.id !== id;
      item = result.item;
      originalId = result.item.id;
      initialSnapshot = JSON.stringify(result.item);
      dirtyStore.value = false;
      toast("Запись сохранена");
      if (!result.validation.ok) {
        toast(`Сохранено, но валидация нашла ${result.validation.errors.length} ошибок`, "warn");
      }
      refresh();
      if (changedPath) navigate(`/collections/${name}/${result.item.id}`);
    } catch (cause) {
      if (cause instanceof ApiError) {
        error = cause.message;
        details = cause.details;
      } else {
        error = errorMessage(cause);
      }
      toast(error, "error");
    } finally {
      saving = false;
    }
  }

  async function remove(): Promise<void> {
    if (!originalId) return;
    const isTagDeletion = name === "tags";
    const ok = await askConfirm({
      title: `Удалить ${info.singular}?`,
      message: isTagDeletion
        ? `Тег «${originalId}» будет удалён и убран из всех карточек. Это действие нельзя отменить без Git.`
        : `Запись «${originalId}» будет удалена. Это действие нельзя отменить без Git.`,
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/api/collections/${name}/${encodeURIComponent(originalId)}`);
      dirtyStore.value = false;
      toast(isTagDeletion ? "Тег удалён и убран из всех карточек" : "Запись удалена");
      refresh();
      navigate(`/collections/${name}`);
    } catch (cause) {
      toast(errorMessage(cause), "error");
    }
  }

  onMount(() => {
    void load();
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
</script>

{#if loading}
  <div class="loading"><span class="spinner"></span>Читаю запись…</div>
{:else if !item}
  <div class="empty">
    <div class="empty__icon"><Icon name="warning" size={24} /></div>
    <h2>Не удалось открыть запись</h2>
    <p>{error}</p>
    <button class="btn btn--ghost btn--xs" type="button" onclick={() => navigate(`/collections/${name}`)}>
      Назад
    </button>
  </div>
{:else}
  <div class="editor-head">
    <button class="icon-btn" type="button" title="К списку" onclick={() => navigate(`/collections/${name}`)}>
      <Icon name="arrowLeft" size={17} />
    </button>
    <div class="editor-title">
      <div class="eyebrow">{isNew ? `Новый ${info.singular}` : `Редактирование · ${info.singular}`}</div>
      <h1>
        {item.id || "Без названия"}
        {#if item.id}
          <span class="badge" style="vertical-align: middle">{name}</span>
        {/if}
      </h1>
    </div>
    <div class="editor-head__actions">
      <span class={["badge", isDirty ? "badge--warn" : "badge--ok"]}>
        {isDirty ? "не сохранено" : "сохранено"}
      </span>
      {#if !isReadOnly}
        <button class="btn btn--cyan btn--xs" type="button" disabled={saving} onclick={save}>
          <Icon name="save" size={15} />
          {saving ? "Сохраняю…" : "Сохранить"}
        </button>
      {/if}
    </div>
  </div>

  {#if isReadOnly}
    <div class="warning" style="margin-bottom: 14px">
      <Icon name="warning" size={15} />
      <span>Рейтинг обновляется автоматически из Google Sheets; запись доступна только для просмотра.</span>
    </div>
  {/if}

  {#if error}
    <div class="error-box" style="margin-bottom: 14px">
      <strong>{error}</strong>
      {#if details.length > 0}
        <ul>
          {#each details as detail}<li>{detail}</li>{/each}
        </ul>
      {/if}
    </div>
  {/if}

  <div class="editor-layout">
    <section class="panel" style="min-width: 0">
      {#if isCards}
        <CardForm name={name as "units" | "buildings" | "misc"} bind:item={item as Card} {bootstrap} {toast} />
      {:else if name === "factions"}
        <FactionForm bind:item={item as Faction} {bootstrap} {toast} />
      {:else if name === "tags"}
        <TagForm bind:item={item as Tag} />
      {:else if name === "maps"}
        <MapForm bind:item={item as MapItem} {toast} />
      {:else if name === "gallery"}
        <GalleryForm bind:item={item as GalleryItemData} {toast} />
      {:else if name === "videos"}
        <VideoForm bind:item={item as VideoItem} />
      {:else if name === "feats"}
        <FeatForm bind:item={item as FeatItem} {toast} />
      {:else if name === "news"}
        <NewsForm bind:item={item as NewsItem} />
      {:else if name === "ratings"}
        <RatingForm bind:item={item as RatingEntry} />
      {:else}
        <SectionForm bind:item={item as Section} />
      {/if}
    </section>

    <aside class="editor-aside">
      <section class="panel aside-card">
        <h3>Запись</h3>
        <div class="aside-list">
          <div class="aside-row"><span>Коллекция</span><b>{name}.json</b></div>
          <div class="aside-row"><span>ID</span><b>{item.id || "—"}</b></div>
          <div class="aside-row"><span>Тип</span><b>{isNew ? "новая" : "существующая"}</b></div>
        </div>
        <p class="aside-note" style="margin-top: 10px">
          <code>src/data/{name}.json</code>
        </p>
      </section>

      <section class="panel aside-card">
        <h3>Действия</h3>
        <div class="aside-actions">
          <a class="btn btn--ghost btn--xs" href={`#/collections/${name}`}>
            <Icon name="arrowLeft" size={14} /> К списку
          </a>
          {#if !isReadOnly}
            <button class="btn btn--red btn--xs" type="button" onclick={remove} disabled={!originalId}>
              <Icon name="trash" size={14} /> Удалить
            </button>
          {/if}
        </div>
        {#if isDirty}
          <p class="aside-note" style="margin-top: 10px; color: var(--gold)">
            <code>Ctrl+S</code> — сохранить.
          </p>
        {/if}
      </section>
    </aside>
  </div>
{/if}
