// U-57 (owner D4) in the Changes list (U-55): "Keep marks on the page", off by default. On, the quiet marks (the claims'
// and the things to do's lines) stay on the page while you read, not only while their list shows in More. Kept on this
// device (pageMarks.ts); the page follows it at once.
import { useEffect, useState } from "react";
import { readKeepMarks, saveKeepMarks } from "./pageMarks";
import { SetItem, SetRow, Switch } from "./kit";

export function KeepMarksSection() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void readKeepMarks().then((v) => { if (live) setOn(v); });
    return () => { live = false; };
  }, []);
  if (on === null) return null;
  return (
    <SetItem testid="cap-keep-marks-section" acted={on}>
      <SetRow>
        <Switch checked={on} testid="cap-keep-marks" label="Keep marks on the page"
          title="Off: the claims and the things to do are marked on the page only while their list shows in More. On: the marks stay while you read."
          onChange={(next) => { setOn(next); void saveKeepMarks(next); }} />
      </SetRow>
    </SetItem>
  );
}
