import React from "react";
import { createRoot } from "react-dom/client";
import Explorer from "./Explorer";
import { samples } from "./sample.js";

const regions = JSON.parse(document.getElementById("boundaries").textContent);
createRoot(document.getElementById("root")).render(
  <Explorer data={samples} regions={regions} initialRegion="경기도 고양시" demo />
);
