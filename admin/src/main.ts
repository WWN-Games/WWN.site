import "../../src/styles/tokens.css";
import "../../src/styles/ui.css";
import "./app.css";
import { mount } from "svelte";

import App from "./App.svelte";

const target = document.getElementById("app");
if (!target) throw new Error("Не найден #app");

mount(App, { target });
