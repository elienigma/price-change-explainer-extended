<script setup>
const user = ref(null),
  initialized = ref(true),
  busy = ref(false),
  error = ref(""),
  notice = ref("");
const data = ref({}),
  history = ref([]),
  summary = ref(null),
  explanation = ref("");
const form = reactive({
  model: "gpt-4.1-mini",
  source: "sample",
  updateSource: "keep",
  sap: "",
  company: "",
  key: "",
  name: "",
  email: "",
  password: "",
  token: "",
  role: "supplier",
  vendor: "",
  item: "",
  price: "",
  currency: "MYR",
  per: 1,
  effective: new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }),
  reason: "",
});
const verified = ref(false);
watch(
  () => [form.key, form.model],
  () => {
    verified.value = false;
  },
);
const product = ref(""),
  decisions = reactive({});
const api = (route, body) =>
  $fetch("/api/" + route, body ? { method: "POST", body } : undefined);
async function refresh() {
  const s = await api("session");
  user.value = s.user;
  initialized.value = s.initialized;
  if (!s.user) return;
  const role = s.user.role;
  data.value = await api(
    {
      admin: "accounts",
      manager: "queue",
      supplier: "items",
      procurement: "products",
    }[role],
  );
  if (role === "admin") form.model = data.value.model;
  if (role === "supplier") {
    history.value = await api("history");
    form.item = data.value.items[0]?.Material || "";
  }
  if (role === "procurement") {
    product.value = Object.keys(data.value)[0];
    await cost();
  }
}
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await fn();
  } catch (e) {
    error.value = e.data?.statusMessage || e.message || "Request failed";
  } finally {
    busy.value = false;
  }
}
async function save(action, body) {
  const result = await api(
    action,
    action === "login" ? { email: body.email, password: body.password } : body,
  );
  form.password = "";
  form.key = "";
  form.token = "";
  form.reason = "";
  notice.value = result.imported
    ? "Imported " +
      result.imported.lines +
      " BOM lines and " +
      result.imported.conditions +
      " supplier conditions."
    : "Saved successfully.";
  await refresh();
}
async function cost() {
  summary.value = null;
  explanation.value = "";
  summary.value = await $fetch("/api/report", {
    query: { product: product.value, date: form.effective },
  });
}
onMounted(() => run(refresh));
</script>
<template>
  <main>
    <header>
      <strong>Randicor Procurement</strong
      ><button
        v-if="user"
        :disabled="busy"
        @click="
          run(async () => {
            await save('logout', {});
            data = {};
            summary = null;
            explanation = '';
            history = [];
          })
        "
      >
        Sign out
      </button>
    </header>
    <h1>
      {{
        user
          ? {
              admin: "Account administration",
              supplier: "Supplier prices",
              manager: "Price review",
              procurement: "Product costing",
            }[user.role]
          : initialized
            ? "Sign in"
            : "Create the first administrator"
      }}
    </h1>
    <p v-if="error" role="alert">{{ error }}</p>
    <p aria-live="polite">{{ busy ? "Working…" : notice }}</p>
    <form
      v-if="!user"
      @submit.prevent="run(() => save(initialized ? 'login' : 'setup', form))"
    >
      <template v-if="!initialized"
        ><label
          >Data source<select v-model="form.source">
            <option value="sample">Use sample data</option>
            <option value="folders">Import company folders</option>
          </select></label
        ><template v-if="form.source === 'folders'"
          ><label
            >SAP export folder (full path on server)<input
              v-model="form.sap"
              required /></label
          ><button
            type="button"
            @click="
              run(async () => {
                form.sap = (await api('browse', { token: form.token })).path;
              })
            "
          >
            Browse SAP folder</button
          ><label
            >Company Excel folder (full path on server)<input
              v-model="form.company"
              required /></label
          ><button
            type="button"
            @click="
              run(async () => {
                form.company = (
                  await api('browse', { token: form.token })
                ).path;
              })
            "
          >
            Browse company folder
          </button></template
        ><label
          >AI provider key<input
            type="password"
            v-model="form.key"
            autocomplete="off"
            required /></label
        ><a
          href="https://platform.openai.com/api-keys"
          target="_blank"
          rel="noreferrer"
          >Get an API key</a
        >
        <details>
          <summary>Advanced model settings</summary>
          <label
            >Model<select v-model="form.model">
              <option>gpt-4.1-mini</option>
              <option>gpt-6-luna</option>
            </select></label
          >
        </details>
        <button
          type="button"
          :disabled="busy"
          @click="
            run(async () => {
              await api('testkey', {
                key: form.key,
                token: form.token,
                model: form.model,
              });
              verified = true;
              notice = 'Key accepted.';
            })
          "
        >
          Test key
        </button></template
      >
      <label v-if="!initialized"
        >Administrator name<input v-model="form.name" required
      /></label>
      <label v-if="!initialized"
        >Operator setup token (if configured)<input
          v-model="form.token"
          type="password"
      /></label>
      <label>Email<input v-model="form.email" type="email" required /></label
      ><label
        >Password<input
          v-model="form.password"
          type="password"
          :minlength="initialized ? 1 : 12"
          required /></label
      ><button :disabled="busy || (!initialized && !verified)">
        {{ initialized ? "Sign in" : "Create account" }}
      </button>
    </form>
    <template v-else-if="user.role === 'admin'"
      ><form @submit.prevent="run(() => save('create', form))">
        <h2>Create account</h2>
        <label>Name<input v-model="form.name" required /></label
        ><label>Email<input v-model="form.email" type="email" required /></label
        ><label
          >Initial password (12 characters minimum)<input
            type="password"
            v-model="form.password"
            minlength="12"
            required /></label
        ><label
          >Role<select v-model="form.role">
            <option
              v-for="r in ['supplier', 'manager', 'procurement', 'admin']"
              :key="r"
            >
              {{ r }}
            </option>
          </select></label
        ><label v-if="form.role === 'supplier'"
          >Supplier<select v-model="form.vendor" required>
            <option v-for="(name, id) in data.vendors" :value="id">
              {{ name }}
            </option>
          </select></label
        ><button :disabled="busy">Create account</button>
      </form>
      <details>
        <summary>Settings</summary>
        <form
          @submit.prevent="
            run(() =>
              save('settings', {
                key: form.key,
                model: form.model,
                source: form.updateSource,
                sap: form.sap,
                company: form.company,
              }),
            )
          "
        >
          <label
            >Replacement provider key (leave blank to keep the current
            key)<input v-model="form.key" type="password" /></label
          ><label
            >Model<select v-model="form.model">
              <option>gpt-4.1-mini</option>
              <option>gpt-6-luna</option>
            </select></label
          ><label
            >Catalogue ({{ data.catalogueSize }} BOM lines)<select
              v-model="form.updateSource"
            >
              <option value="keep">Keep current catalogue</option>
              <option value="sample">Reload sample data</option>
              <option value="folders">Import folders</option>
            </select></label
          ><template v-if="form.updateSource === 'folders'"
            ><label
              >SAP export folder<input v-model="form.sap" required /></label
            ><label
              >Company Excel folder<input
                v-model="form.company"
                required /></label></template
          ><button :disabled="busy">Test and save settings</button>
        </form>
      </details>
      <section>
        <p v-for="warning in data.warnings">{{ warning }}</p>
        <h2>Accounts</h2>
        <article v-for="u in data.users">
          {{ u.name }} · {{ u.role }} · {{ u.active ? "Active" : "Disabled" }}
          <button
            v-if="u.active && u.id !== user.id"
            :disabled="busy"
            @click="run(() => save('disable', { id: u.id }))"
          >
            Disable {{ u.name }}
          </button>
        </article>
      </section></template
    >
    <template v-else-if="user.role === 'supplier'"
      ><form @submit.prevent="run(() => save('submit', form))">
        <h2>Submit a price</h2>
        <label
          >Item<select v-model="form.item" required>
            <option v-for="p in data.items" :value="p.Material">
              {{ p.Material }} · {{ p["Material description"] }} ({{
                p["Net price"]
              }}
              {{ p.Crcy }} per {{ p.Per }})
            </option>
          </select></label
        ><label
          >Price<input
            v-model="form.price"
            inputmode="decimal"
            pattern="(0|[1-9][0-9]{0,8})(\.[0-9]{1,6})?"
            required
        /></label>
        <label
          >Currency<select v-model="form.currency">
            <option v-for="c in data.currencies">{{ c }}</option>
          </select></label
        ><label
          >Price per units<select v-model="form.per">
            <option v-for="n in [1, 100, 1000]" :value="n">{{ n }}</option>
          </select></label
        ><label
          >Effective date<input
            type="date"
            v-model="form.effective"
            required /></label
        ><label
          >Reason<textarea
            v-model="form.reason"
            maxlength="1000"
            required
          /></label
        ><button :disabled="busy">Submit for review</button>
      </form>
      <section>
        <h2>Submission history</h2>
        <p v-if="!history.length">No submissions yet.</p>
        <article v-for="s in history">
          <strong>#{{ s.id }} · {{ s.status }}</strong>
          <p>
            {{ s.item }} · {{ s.price }} {{ s.currency }} per {{ s.per }} ·
            effective {{ s.effective }}
          </p>
          <p>Submitted {{ s.created }} UTC · {{ s.reason }}</p>
          {{ s.decision }}
        </article>
      </section></template
    >
    <section v-else-if="user.role === 'manager'">
      <a href="/api/export" download>Download approved SAP price file</a>
      <p v-if="!data.length">No pending submissions.</p>
      <article v-for="s in data">
        <h2>#{{ s.id }} · Item {{ s.item }}</h2>
        <p>
          Supplier {{ s.vendor }} · {{ s.price }} {{ s.currency }} per
          {{ s.per }} · {{ s.effective }}
        </p>
        <strong v-if="s.flag"
          >Review price variance above 30% or missing baseline</strong
        >
        <p>{{ s.reason }}</p>
        <label
          >Decision reason<textarea
            v-model="decisions[s.id]"
            maxlength="1000"
          /></label
        ><button
          v-for="status in ['approved', 'rejected']"
          :disabled="busy || !decisions[s.id]?.trim()"
          @click="
            run(() =>
              save('decide', { id: s.id, status, decision: decisions[s.id] }),
            )
          "
        >
          {{ status === "approved" ? "Approve" : "Reject" }}
        </button>
      </article>
    </section>
    <section v-else>
      <form @submit.prevent="run(cost)">
        <label
          >Product<select
            v-model="product"
            @change="
              summary = null;
              explanation = '';
            "
          >
            <option v-for="(name, id) in data" :value="id">{{ name }}</option>
          </select></label
        ><label
          >As of date<input
            v-model="form.effective"
            @change="
              summary = null;
              explanation = '';
            "
            type="date"
            required /></label
        ><button :disabled="busy">Calculate costs</button>
      </form>
      <template v-if="summary"
        ><h2>Product cost in MYR</h2>
        <p>
          Last year {{ summary.old }} · SAP {{ summary.current }} · Re-costed
          <strong>{{ summary.next }}</strong>
        </p>
        <button
          :disabled="busy"
          @click="
            run(async () => {
              const a = await api('explain', { product, date: form.effective });
              explanation = a.mode + '\n' + a.text;
            })
          "
        >
          Explain changes
        </button>
        <p class="answer">{{ explanation }}</p>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Component</th>
                <th>Last year</th>
                <th>SAP</th>
                <th>Re-costed</th>
                <th>Change vs SAP</th>
                <th>Change vs last year</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in summary.lines">
                <td>{{ l.item }} · {{ l.name }}</td>
                <td>{{ l.old ?? "No match" }}</td>
                <td>{{ l.current }}</td>
                <td>{{ l.next }}</td>
                <td>{{ l.change }}</td>
                <td>{{ l.sinceLastYear }}</td>
                <td>
                  {{ l.warning }}
                  <p v-for="r in l.reasons">
                    #{{ r.id }} {{ r.vendor }} · {{ r.date }} · {{ r.reason }}
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div></template
      >
    </section>
  </main>
</template>
<style>
html {
  font: 16px/1.55 system-ui;
  color: #162f37;
  background: #f1f5f4;
}
main {
  max-width: 1050px;
  margin: auto;
  padding: 24px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 2px solid #24655e;
  padding-bottom: 16px;
}
h1 {
  font-size: clamp(2rem, 5vw, 3rem);
  margin-bottom: 0;
}
form,
article,
table {
  background: white;
  border: 1px solid #ccd8d5;
  border-radius: 8px;
  padding: 20px;
  margin: 12px 0;
}
form {
  max-width: 580px;
}
label {
  display: grid;
  margin: 10px 0;
  font-weight: 600;
}
input,
textarea,
select,
button {
  font: inherit;
  padding: 8px;
  border: 1px solid #637771;
  border-radius: 4px;
  max-width: 100%;
  box-sizing: border-box;
}
button {
  background: #15554f;
  color: white;
  cursor: pointer;
  margin: 4px;
}
button:disabled {
  opacity: 0.65;
}
a {
  color: #134d70;
}
.scroll {
  overflow: auto;
}
td,
th {
  text-align: left;
  padding: 8px;
  border-bottom: 1px solid #d1dcd8;
}
.answer {
  white-space: pre-line;
}
[role="alert"] {
  color: #8c2316;
}
:focus-visible {
  outline: 3px solid #0966ad;
  outline-offset: 2px;
}
</style>
