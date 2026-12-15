<script lang="ts">
  import type { VideoItem } from "../../shared/types";
  import { extractYouTubeId } from "../../shared/youtube";
  import { api } from "../lib/api";
  import LocalizedInput from "./LocalizedInput.svelte";

  interface Props {
    item: VideoItem;
  }

  const { item = $bindable() }: Props = $props();

  let metadataLoading = $state(false);
  let metadataError = $state("");
  let metadataStatus = $state("");
  let lastLoadedId = $state(item.youtubeId.trim());
  let lastLoadedTitle = $state(item.title.ru === item.title.en ? item.title.ru : "");
  let requestCounter = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const resolvedYoutubeId = $derived(extractYouTubeId(item.youtubeId));

  function setDesc(lang: "ru" | "en", value: string): void {
    const current = item.desc ?? { ru: "", en: "" };
    const next = { ...current, [lang]: value };
    item.desc = next.ru || next.en ? next : undefined;
  }

  async function loadMetadata(input: string, force = false): Promise<void> {
    const id = extractYouTubeId(input);
    if (!id || (!force && id === lastLoadedId)) return;
    const requestId = ++requestCounter;
    metadataLoading = true;
    metadataError = "";
    metadataStatus = "";
    try {
      const metadata = await api.get<{ youtubeId: string; title: string; date: string }>(
        `/api/youtube?youtubeId=${encodeURIComponent(id)}`,
      );
      if (requestId !== requestCounter) return;
      lastLoadedId = metadata.youtubeId;
      item.youtubeId = metadata.youtubeId;
      const titleEmpty = !item.title.ru.trim() && !item.title.en.trim();
      const titleAuto =
        lastLoadedTitle !== "" &&
        item.title.ru === lastLoadedTitle &&
        item.title.en === lastLoadedTitle;
      if (titleEmpty || titleAuto) {
        item.title = { ru: metadata.title, en: metadata.title };
      }
      lastLoadedTitle = metadata.title;
      item.date = metadata.date;
      metadataStatus = "Название и дата загружены с YouTube";
    } catch (cause) {
      if (requestId !== requestCounter) return;
      metadataError = cause instanceof Error ? cause.message : String(cause);
    } finally {
      if (requestId === requestCounter) metadataLoading = false;
    }
  }

  $effect(() => {
    const id = resolvedYoutubeId;
    if (timer) clearTimeout(timer);
    if (!id || id === lastLoadedId) return;
    timer = setTimeout(() => {
      void loadMetadata(id);
    }, 500);
    return () => {
      if (timer) clearTimeout(timer);
    };
  });
</script>

<div class="form-section">
  <div class="form-section__title">Видео <span>порядок и дата — автоматически</span></div>
  <div class="form-grid form-grid--four">
    <div class="field">
      <label for="video-id">ID</label>
      <input id="video-id" value={item.id} spellcheck="false" placeholder="review-2026" oninput={(event) => (item.id = event.currentTarget.value)} />
    </div>
    <div class="field">
      <label for="video-youtube">YouTube ID или ссылка</label>
      <input
        id="video-youtube"
        value={item.youtubeId}
        spellcheck="false"
        placeholder="https://youtu.be/… или dQw4w9WgXcQ"
        oninput={(event) => (item.youtubeId = event.currentTarget.value)}
        onblur={() => {
          if (resolvedYoutubeId) item.youtubeId = resolvedYoutubeId;
        }}
      />
    </div>
    <div class="field">
      <label for="video-lang">Язык</label>
      <select id="video-lang" value={item.lang} onchange={(event) => (item.lang = event.currentTarget.value as "ru" | "en")}>
        <option value="ru">RU</option>
        <option value="en">EN</option>
      </select>
    </div>
    <div class="field">
      <span class="field__label">Дата публикации</span>
      <span class="field__hint">{item.date ?? "Определится автоматически при сохранении"}</span>
    </div>
  </div>
  <div class="field">
    <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap">
      <button
        class="btn btn--ghost btn--small"
        type="button"
        disabled={metadataLoading || !resolvedYoutubeId}
        onclick={() => void loadMetadata(item.youtubeId, true)}
      >
        {metadataLoading ? "Загружаю…" : "Загрузить данные с YouTube"}
      </button>
      {#if metadataStatus}<span class="field__hint">{metadataStatus}</span>{/if}
      {#if metadataError}<span class="field__hint" style="color: var(--red)">{metadataError}</span>{/if}
    </div>
    <span class="field__hint">Название и дата публикации подтягиваются из YouTube автоматически.</span>
  </div>
  <LocalizedInput
    label="Название"
    value={item.title}
    placeholder="Обзор WWN"
    hint="Подставляется из YouTube; можно исправить вручную."
  />
  <div class="form-grid span-all">
    <div class="field">
      <span class="field__label">Описание · RU</span>
      <textarea
        rows={3}
        placeholder="Короткое описание"
        value={item.desc?.ru ?? ""}
        oninput={(event) => setDesc("ru", event.currentTarget.value)}
      ></textarea>
    </div>
    <div class="field">
      <span class="field__label">Описание · EN</span>
      <textarea
        rows={3}
        placeholder="Short description"
        value={item.desc?.en ?? ""}
        oninput={(event) => setDesc("en", event.currentTarget.value)}
      ></textarea>
    </div>
  </div>
</div>
