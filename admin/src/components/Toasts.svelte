<script lang="ts">
  import type { ToastItem } from "../../shared/types";

  interface Props {
    items: ToastItem[];
    onclose: (id: number) => void;
  }

  const { items, onclose }: Props = $props();
</script>

<div class="toasts" aria-live="polite" aria-atomic="false">
  {#each items as toast (toast.id)}
    <div class={["toast", { "toast--error": toast.type === "error", "toast--warn": toast.type === "warn" }]}>
      <span>{toast.message}</span>
      <button type="button" class="toast__close" aria-label="Закрыть" onclick={() => onclose(toast.id)}>
        ×
      </button>
    </div>
  {/each}
</div>
