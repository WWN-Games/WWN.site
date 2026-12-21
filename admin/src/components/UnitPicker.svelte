<script lang="ts">
  import { foldSearch } from "../../../src/lib/utils";
  import type { Card } from "../../shared/types";
  import Icon from "./Icon.svelte";

  interface Props {
    selected: string[];
    units: Card[];
    onchange: (ids: string[]) => void;
    kind?: "unit" | "building" | "card";
  }

  const { selected, units, onchange, kind = "unit" }: Props = $props();
  const noun = $derived(kind === "building" ? "здание" : kind === "card" ? "карточка" : "юнит");
  const emptyText = $derived(
    kind === "building"
      ? "Здания не найдены."
      : kind === "card"
        ? "Карточки не найдены."
        : "Юниты не найдены.",
  );

  let search = $state("");
  const query = $derived(foldSearch(search.trim()));
  const filtered = $derived(
    query
      ? units.filter((unit) =>
          foldSearch(`${unit.id} ${unit.name.ru} ${unit.name.en}`).includes(query),
        )
      : units,
  );

  function toggle(id: string): void {
    onchange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }
</script>

<div class="tag-picker">
  <div class="tag-picker__selected">
    {#each selected as id (id)}
      {const unit = $derived(units.find((item) => item.id === id))}
      <span class="tag-chip">
        {unit?.name.ru ?? id}
        <button type="button" aria-label={`Убрать ${id}`} onclick={() => toggle(id)}>
          <Icon name="close" size={10} />
        </button>
      </span>
    {/each}
  </div>
  <input
    class="input"
    type="search"
    bind:value={search}
    placeholder={`Найти ${noun}…`}
    aria-label={`Поиск: ${noun}`}
  />
  <div class="tag-picker__panel">
    {#each filtered as unit (unit.id)}
      <label class="tag-option">
        <input
          type="checkbox"
          checked={selected.includes(unit.id)}
          onchange={() => toggle(unit.id)}
        />
        <span>{unit.name.ru}</span>
        <span class="badge ml-auto">{unit.id}</span>
      </label>
    {/each}
    {#if filtered.length === 0}
      <p class="aside-note">{emptyText}</p>
    {/if}
  </div>
</div>
