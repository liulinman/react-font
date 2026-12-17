import { CLASSROOM_ENABLED } from "@font/ui/features";

if (CLASSROOM_ENABLED) {
  void import("./main");
} else {
  document.getElementById("root")!.textContent = "当前版本未开放教师端。";
}
