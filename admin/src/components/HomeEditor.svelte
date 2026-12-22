<script lang="ts">
  import { onMount } from "svelte";

  import type { HomeData, ToastFn, ValidationState } from "../../shared/types";
  import { ApiError, api, errorMessage } from "../lib/api";
  import { dirty as dirtyStore } from "../lib/dirty.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    toast: ToastFn;
    refresh: () => void;
  }

  const { toast, refresh }: Props = $props();

  let home = $state<HomeData | null>(null);
  let loading = $state(true);
  let saving = $state(false);
  let error = $state("");
  let details = $state<string[]>([]);
  let initialSnapshot = $state("");

  const isDirty = $derived(home ? JSON.stringify(home) !== initialSnapshot : false);

  $effect(() => {
    dirtyStore.value = isDirty;
    return () => dirtyStore.value = false;
  });

  async function load(): Promise<void> {
    loading = true;
    try {
      const data = await api.get<HomeData>("/api/home");
      home = structuredClone(data);
      initialSnapshot = JSON.stringify(data);
      error = "";
      details = [];
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }

  async function save(): Promise<void> {
    if (!home || saving) return;
    saving = true;
    error = "";
    details = [];
    try {
      const result = await api.post<{ home: HomeData; validation: ValidationState }>(
        "/api/home",
        home,
      );
      home = structuredClone(result.home);
      initialSnapshot = JSON.stringify(result.home);
      dirtyStore.value = false;
      toast("Настройки главной сохранены");
      if (!result.validation.ok) {
        toast(`Сохранено, но валидация нашла ${result.validation.errors.length} ошибок`, "warn");
      }
      refresh();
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

  function setVersion(value: string): void {
    if (home) home.version = value;
  }

  function setStatus(value: HomeData["status"]): void {
    if (home) home.status = value;
  }

  function setLink(key: keyof HomeData["links"], value: string): void {
    if (home) home.links[key] = value;
  }

  onMount(() => {
    void load();
  });
</script>

{#if loading}
  <div class="loading"><span class="spinner"></span>Читаю настройки главной…</div>
{:else if error && !home}
  <div class="error-box">
    <strong>{error}</strong>
    {#if details.length > 0}
      <ul>
        {#each details as detail}
          <li>{detail}</li>
        {/each}
      </ul>
    {/if}
  </div>
{:else if home}
  <div class="page-head">
    <div>
      <div class="eyebrow">Настройки сайта</div>
      <h1>Главная</h1>
    </div>
    <div class="page-head__actions">
      <span class={["badge", isDirty ? "badge--warn" : "badge--ok"]}>
        {isDirty ? "не сохранено" : "сохранено"}
      </span>
      <button class="btn btn--cyan btn--xs" type="button" disabled={saving} onclick={save}>
        <Icon name="save" size={15} />
        {saving ? "Сохраняю…" : "Сохранить"}
      </button>
    </div>
  </div>

  {#if error}
    <div class="error-box" style="margin-bottom: 14px">
      <strong>{error}</strong>
      {#if details.length > 0}
        <ul>
          {#each details as detail}
            <li>{detail}</li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  <div class="panel">
    <div class="panel__head">
      <h2>Версия и статус</h2>
      <span>бейдж на главной</span>
    </div>
    <div class="panel__body">
      <div class="form-grid form-grid--two">
        <div class="field">
          <label for="home-version">Версия</label>
          <input
            id="home-version"
            value={home.version}
            placeholder="1.1.6"
            oninput={(event) => setVersion(event.currentTarget.value)}
          />
          <span class="field__hint">Показывается в бейдже над заголовком главной.</span>
        </div>
        <div class="field">
          <label for="home-status">Статус</label>
          <select
            id="home-status"
            value={home.status}
            onchange={(event) => setStatus(event.currentTarget.value as HomeData["status"])}
          >
            <option value="none">Без плашки</option>
            <option value="soon">Скоро (Soon)</option>
            <option value="released">Новое (New)</option>
          </select>
          <span class="field__hint">Добавляет плашку рядом с версией: «Скоро» или «Новое».</span>
        </div>
      </div>
      <div class="quick-actions" style="margin-top: 12px">
        <span class="badge badge--cyan">Версия {home.version.trim() || "…"}</span>
        {#if home.status === "soon"}
          <span class="badge badge--warn">Скоро / Soon</span>
        {:else if home.status === "released"}
          <span class="badge badge--ok">Новое / New</span>
        {/if}
      </div>
    </div>
  </div>

  <div class="panel">
    <div class="panel__head">
      <h2>Ссылки</h2>
      <span>главная, подвал и видео</span>
    </div>
    <div class="panel__body form-grid form-grid--two">
      <div class="field">
        <label for="home-steam">Steam Workshop</label>
        <input
          id="home-steam"
          type="url"
          value={home.links.steam}
          oninput={(event) => setLink("steam", event.currentTarget.value)}
        />
      </div>
      <div class="field">
        <label for="home-drive">Google Drive</label>
        <input
          id="home-drive"
          type="url"
          value={home.links.drive}
          oninput={(event) => setLink("drive", event.currentTarget.value)}
        />
      </div>
      <div class="field">
        <label for="home-discord">Discord</label>
        <input
          id="home-discord"
          type="url"
          value={home.links.discord}
          oninput={(event) => setLink("discord", event.currentTarget.value)}
        />
      </div>
      <div class="field">
        <label for="home-telegram">Telegram</label>
        <input
          id="home-telegram"
          type="url"
          value={home.links.telegram}
          oninput={(event) => setLink("telegram", event.currentTarget.value)}
        />
      </div>
      <div class="field">
        <label for="home-youtube-ru">YouTube · RU</label>
        <input
          id="home-youtube-ru"
          type="url"
          value={home.links.youtubeRu}
          oninput={(event) => setLink("youtubeRu", event.currentTarget.value)}
        />
      </div>
      <div class="field">
        <label for="home-youtube-en">YouTube · EN</label>
        <input
          id="home-youtube-en"
          type="url"
          value={home.links.youtubeEn}
          oninput={(event) => setLink("youtubeEn", event.currentTarget.value)}
        />
      </div>
    </div>
  </div>
{/if}
