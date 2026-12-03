// BB가 플러그인에 공유하는 라이브러리는 호스트가 먼저 준비한다.
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as JsxRuntime from "react/jsx-runtime";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Popover from "@radix-ui/react-popover";
import * as Tooltip from "@radix-ui/react-tooltip";
import * as cva from "class-variance-authority";
import * as clsx from "clsx";
import * as tailwindMerge from "tailwind-merge";
import * as zod from "zod";
import * as host from "./host";

Object.assign(globalThis, {
  __bbPluginRuntime: {
    react: React,
    reactDom: ReactDOM,
    jsxRuntime: JsxRuntime,
    radixDropdownMenu: DropdownMenu,
    radixPopover: Popover,
    radixTooltip: Tooltip,
    classVarianceAuthority: cva,
    clsx,
    tailwindMerge,
    zod,
    pluginSdkApp: host,
  },
});
