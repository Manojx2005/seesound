// Code that is fetched after the first screen. React.lazy keeps a failed load for good and waits a moment even for code that is here; this does neither.

/** One late file. fetch: () => import(…). load() never rejects: status() says how it went, and after a failure the next load() tries again. */
export function createPart(fetch) {
  let module = null;
  let loading = null;
  let status = 'waiting'; // or 'ready', 'failed'
  const watching = new Set();
  const say = (next) => { status = next; watching.forEach((changed) => changed()); };
  return {
    load() {
      if (loading) return loading;
      if (status === 'failed') say('waiting');
      loading = fetch().then((loaded) => { module = loaded; say('ready'); }, () => {
        loading = null;
        say(watching.size ? 'failed' : 'waiting'); // fetched ahead and not shown yet: nobody has to know
      });
      return loading;
    },
    module: () => module,
    status: () => status,
    subscribe(changed) {
      watching.add(changed);
      return () => {
        watching.delete(changed);
        if (!watching.size && status === 'failed') status = 'waiting'; // opened again, it starts afresh
      };
    },
  };
}
