// One record, isolated from ordinary preferences. Only a user pause writes data.
// readwrite transactions serialize comparison and replacement across open tabs.
export async function openStore(dbFactory = globalThis.indexedDB) {
  const db = await new Promise((resolve, reject) => {
    const req = dbFactory.open("agent-desk-rehearsal-v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("snapshots");
    req.onblocked = () => reject(Error("此设备暂时无法打开暂存空间。"));
    req.onerror = () => reject(Error("此浏览器不允许暂存。"));
    req.onsuccess = () => resolve(req.result);
  });
  db.onversionchange = () => db.close();
  function transaction(update, expected, next) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("snapshots", update ? "readwrite" : "readonly");
      const space = tx.objectStore("snapshots");
      const get = space.get("focus");
      let ret;
      tx.onabort = () =>
        reject(Error("未完成暂存操作，请核对浏览器存储权限。"));
      tx.oncomplete = () => resolve(ret);
      get.onsuccess = () => {
        const current = get.result ?? null;
        if (!update) {
          ret = current;
          return;
        }
        ret = current === expected;
        if (ret) {
          if (next === null) space.delete("focus");
          else space.put(next, "focus");
        }
      };
    });
  }
  return {
    read: () => transaction(false),
    swap: (expected, next) => transaction(true, expected, next),
    close: () => db.close(),
  };
}
export function ephemeral() {
  let record = null;
  return {
    read: async () => record,
    swap: async (expected, next) => {
      if (expected !== record) return false;
      record = next;
      return true;
    },
    close: () => {},
  };
}
