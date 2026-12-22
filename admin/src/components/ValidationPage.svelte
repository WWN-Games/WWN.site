<script lang="ts">
  import type { ToastFn, ValidationState } from "../../shared/types";
  import { api, errorMessage } from "../lib/api";
  import Icon from "./Icon.svelte";

  interface Props {
    navigate: (path: string) => void;
    toast: ToastFn;
    initial: ValidationState;
    refresh: () => void;
  }

  const { navigate, toast, initial, refresh }: Props = $props();

  let validation = $state<ValidationState>({ ok: true, errors: [], checkedAt: "" });
  let running = $state(false);

  $effect(() => {
    validation = initial;
  });

  function routeFor(error: string): string | null {
    const tutorial = /src\/content\/tutorials\/(?:ru|en)\/(.+?)\.md/.exec(error);
    if (tutorial) return `/tutorial/${tutorial[1]}`;
    const article = /src\/content\/wiki\/(?:ru|en)\/([^/]+)\/(.+?)\.md/.exec(error);
    if (article) return `/article/${article[1]}/${article[2]}`;
    if (error.includes("src/data/home.json")) return "/home";
    const data =
      /src\/data\/(units|buildings|misc|factions|tags|sections|maps|gallery|videos|feats|news|ratings)\.json/.exec(
        error,
      );
    if (data) return `/collections/${data[1]}`;
    return null;
  }

  async function run(): Promise<void> {
    running = true;
    try {
      validation = await api.post<ValidationState>("/api/validate", {});
      toast(validation.ok ? "Валидация пройдена" : `Найдено ошибок: ${validation.errors.length}`, validation.ok ? "ok" : "warn");
      refresh();
    } catch (cause) {
      toast(errorMessage(cause), "error");
    } finally {
      running = false;
    }
  }

  const checked = $derived(
    validation.checkedAt ? new Date(validation.checkedAt).toLocaleString("ru-RU") : "—",
  );

</script>

<div class="page-head">
  <div>
    <div class="eyebrow">Контроль качества</div>
    <h1>Проверка контента</h1>
  </div>
  <div class="page-head__actions">
    <span class={["badge", validation.ok ? "badge--ok" : "badge--bad"]}>
      {validation.ok ? "всё чисто" : `${validation.errors.length} ошибок`}
    </span>
    <button class="btn btn--cyan btn--xs" type="button" disabled={running} onclick={run}>
      <Icon name="refresh" size={15} />
      {running ? "Проверяю…" : "Проверить снова"}
    </button>
  </div>
</div>

<div class="stats-grid" style="grid-template-columns: repeat(3, minmax(0, 1fr))">
  <div class="stat">
    <div class="stat__label">Статус</div>
    <div class="stat__value">{validation.ok ? "OK" : validation.errors.length}</div>
    <div class="stat__hint">{validation.ok ? "можно коммитить" : "ошибок в контенте"}</div>
  </div>
  <div class="stat">
    <div class="stat__label">Последняя проверка</div>
    <div class="stat__value" style="font-size: 16px; line-height: 1.4; padding-top: 5px">{checked}</div>
    <div class="stat__hint">локальное время</div>
  </div>
  <div class="stat">
    <div class="stat__label">Команда</div>
    <div class="stat__value" style="font-size: 15px; line-height: 1.4; padding-top: 6px">
      <code>pnpm validate</code>
    </div>
    <div class="stat__hint">тот же результат в терминале и CI</div>
  </div>
</div>

<section class="panel">
  <div class="panel__head">
    <h2>{validation.ok ? "Ошибок нет" : "Ошибки"}</h2>
    <span>{validation.errors.length}</span>
  </div>
  <div class="panel__body" style="display: grid; gap: 8px">
    {#if validation.ok}
      <div class="success-box">Ошибок нет.</div>
    {:else}
      {#each validation.errors as error, index}
        {const route = $derived(routeFor(error))}
        <div class="warning warning--error" style="align-items: flex-start; font-family: var(--font-mono); font-size: 11.5px">
          <span style="opacity: .55; min-width: 24px">{index + 1}.</span>
          <span style="flex: 1; overflow-wrap: anywhere">{error}</span>
          {#if route}
            <button class="btn btn--ghost btn--xs" type="button" onclick={() => navigate(route)}>
              Открыть
            </button>
          {/if}
        </div>
      {/each}
    {/if}
  </div>
</section>


