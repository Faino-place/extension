// node_modules/compromise/src/API/world.js
var methods = {
  one: {},
  two: {},
  three: {},
  four: {}
};
var model = {
  one: {},
  two: {},
  three: {}
};
var compute = {};
var hooks = [];
var world_default = { methods, model, compute, hooks };

// node_modules/compromise/src/API/methods/compute.js
var fns = {
  compute: function(input) {
    const { world } = this;
    const compute2 = world.compute;
    if (typeof input === "string" && Object.hasOwn(compute2, input)) {
      compute2[input](this);
    } else if (Array.isArray(input)) {
      input.forEach((name) => {
        if (Object.hasOwn(world.compute, name)) {
          compute2[name](this);
        } else {
          console.warn("no compute:", input);
        }
      });
    } else if (typeof input === "function") {
      input(this);
    } else {
      console.warn("no compute:", input);
    }
    return this;
  }
};
var compute_default = fns;

// node_modules/compromise/src/API/methods/loops.js
var forEach = function(cb) {
  const ptrs = this.fullPointer;
  ptrs.forEach((ptr, i) => {
    const view = this.update([ptr]);
    cb(view, i);
  });
  return this;
};
var map = function(cb, empty) {
  const ptrs = this.fullPointer;
  const res = ptrs.map((ptr, i) => {
    const view = this.update([ptr]);
    const out = cb(view, i);
    if (out === undefined) {
      return this.none();
    }
    return out;
  });
  if (res.length === 0) {
    return empty || this.update([]);
  }
  if (res[0] !== undefined) {
    if (typeof res[0] === "string") {
      return res;
    }
    if (typeof res[0] === "object" && (res[0] === null || !res[0].isView)) {
      return res;
    }
  }
  let all = [];
  res.forEach((ptr) => {
    all = all.concat(ptr.fullPointer);
  });
  return this.toView(all);
};
var filter = function(cb) {
  let ptrs = this.fullPointer;
  ptrs = ptrs.filter((ptr, i) => {
    const view = this.update([ptr]);
    return cb(view, i);
  });
  const res = this.update(ptrs);
  return res;
};
var find = function(cb) {
  const ptrs = this.fullPointer;
  const found = ptrs.find((ptr, i) => {
    const view = this.update([ptr]);
    return cb(view, i);
  });
  return this.update([found]);
};
var some = function(cb) {
  const ptrs = this.fullPointer;
  return ptrs.some((ptr, i) => {
    const view = this.update([ptr]);
    return cb(view, i);
  });
};
var random = function(n = 1) {
  let ptrs = this.fullPointer;
  let r = Math.floor(Math.random() * ptrs.length);
  if (r + n > this.length) {
    r = this.length - n;
    r = r < 0 ? 0 : r;
  }
  ptrs = ptrs.slice(r, r + n);
  return this.update(ptrs);
};
var loops_default = { forEach, map, filter, find, some, random };

// node_modules/compromise/src/API/methods/utils.js
var utils = {
  termList: function() {
    return this.methods.one.termList(this.docs);
  },
  terms: function(n) {
    const m = this.match(".");
    return typeof n === "number" ? m.eq(n) : m;
  },
  groups: function(group) {
    if (group || group === 0) {
      return this.update(this._groups[group] || []);
    }
    const res = {};
    Object.keys(this._groups).forEach((k) => {
      res[k] = this.update(this._groups[k]);
    });
    return res;
  },
  eq: function(n) {
    let ptr = this.pointer;
    if (!ptr) {
      ptr = this.docs.map((_doc, i) => [i]);
    }
    if (ptr[n]) {
      return this.update([ptr[n]]);
    }
    return this.none();
  },
  first: function() {
    return this.eq(0);
  },
  last: function() {
    const n = this.fullPointer.length - 1;
    return this.eq(n);
  },
  firstTerms: function() {
    return this.match("^.");
  },
  lastTerms: function() {
    return this.match(".$");
  },
  slice: function(min, max) {
    let pntrs = this.pointer || this.docs.map((_o, n) => [n]);
    pntrs = pntrs.slice(min, max);
    return this.update(pntrs);
  },
  all: function() {
    return this.update().toView();
  },
  fullSentences: function() {
    const ptrs = this.fullPointer.map((a) => [a[0]]);
    return this.update(ptrs).toView();
  },
  none: function() {
    return this.update([]);
  },
  isDoc: function(b) {
    if (!b || !b.isView) {
      return false;
    }
    const aPtr = this.fullPointer;
    const bPtr = b.fullPointer;
    if (!aPtr.length === bPtr.length) {
      return false;
    }
    return aPtr.every((ptr, i) => {
      if (!bPtr[i]) {
        return false;
      }
      return ptr[0] === bPtr[i][0] && ptr[1] === bPtr[i][1] && ptr[2] === bPtr[i][2];
    });
  },
  wordCount: function() {
    return this.docs.reduce((count, terms) => {
      count += terms.filter((t) => t.text !== "").length;
      return count;
    }, 0);
  },
  isFull: function() {
    const ptrs = this.pointer;
    if (!ptrs) {
      return true;
    }
    if (ptrs.length === 0 || ptrs[0][0] !== 0) {
      return false;
    }
    let wantTerms = 0;
    let haveTerms = 0;
    this.document.forEach((terms) => wantTerms += terms.length);
    this.docs.forEach((terms) => haveTerms += terms.length);
    return wantTerms === haveTerms;
  },
  getNth: function(n) {
    if (typeof n === "number") {
      return this.eq(n);
    } else if (typeof n === "string") {
      return this.if(n);
    }
    return this;
  }
};
utils.group = utils.groups;
utils.fullSentence = utils.fullSentences;
utils.sentence = utils.fullSentences;
utils.lastTerm = utils.lastTerms;
utils.firstTerm = utils.firstTerms;
var utils_default = utils;

// node_modules/compromise/src/API/methods/index.js
var methods2 = { ...utils_default, ...compute_default, ...loops_default };
methods2.get = methods2.eq;
var methods_default = methods2;

// node_modules/compromise/src/API/View.js
class View {
  constructor(document, pointer, groups = {}) {
    const props = [
      ["document", document],
      ["world", world_default],
      ["_groups", groups],
      ["_cache", null],
      ["viewType", "View"]
    ];
    props.forEach((a) => {
      Object.defineProperty(this, a[0], {
        value: a[1],
        writable: true
      });
    });
    this.ptrs = pointer;
  }
  get docs() {
    let docs = this.document;
    if (this.ptrs) {
      docs = world_default.methods.one.getDoc(this.ptrs, this.document);
    }
    return docs;
  }
  get pointer() {
    return this.ptrs;
  }
  get methods() {
    return this.world.methods;
  }
  get model() {
    return this.world.model;
  }
  get hooks() {
    return this.world.hooks;
  }
  get isView() {
    return true;
  }
  get found() {
    return this.docs.length > 0;
  }
  get length() {
    return this.docs.length;
  }
  get fullPointer() {
    const { docs, ptrs, document } = this;
    const pointers = ptrs || docs.map((_d, n) => [n]);
    return pointers.map((a) => {
      let [n, start, end, id, endId] = a;
      start ||= 0;
      end ||= (document[n] || []).length;
      if (document[n]?.[start]) {
        id ||= document[n][start].id;
        if (document[n][end - 1]) {
          endId ||= document[n][end - 1].id;
        }
      }
      return [n, start, end, id, endId];
    });
  }
  update(pointer) {
    const m = new View(this.document, pointer);
    if (this._cache && pointer?.length > 0) {
      const cache = [];
      pointer.forEach((ptr, i) => {
        const [n, start, end] = ptr;
        if (ptr.length === 1) {
          cache[i] = this._cache[n];
        } else if (start === 0 && this.document[n].length === end) {
          cache[i] = this._cache[n];
        }
      });
      if (cache.length > 0) {
        m._cache = cache;
      }
    }
    m.world = this.world;
    return m;
  }
  toView(pointer) {
    return new View(this.document, pointer || this.pointer);
  }
  fromText(input) {
    const { methods: methods3 } = this;
    const document = methods3.one.tokenize.fromString(input, this.world);
    const doc = new View(document);
    doc.world = this.world;
    doc.compute(["normal", "freeze", "lexicon"]);
    if (this.world.compute.preTagger) {
      doc.compute("preTagger");
    }
    doc.compute("unfreeze");
    return doc;
  }
  clone() {
    let document = this.document.slice(0);
    document = document.map((terms) => {
      return terms.map((term) => {
        term = { ...term };
        term.tags = new Set(term.tags);
        return term;
      });
    });
    const m = this.update(this.pointer);
    m.document = document;
    m._cache = this._cache;
    return m;
  }
}
Object.assign(View.prototype, methods_default);
var View_default = View;

// node_modules/compromise/src/_version.js
var _version_default = "14.18.0";

// node_modules/compromise/src/API/extend.js
var isObject = function(item) {
  return item && typeof item === "object" && !Array.isArray(item);
};
var isUnsafeKey = (key) => key === "__proto__" || key === "constructor" || key === "prototype";
function mergeDeep(model2, plugin) {
  if (isObject(plugin)) {
    for (const key in plugin) {
      if (isUnsafeKey(key)) {
        continue;
      }
      if (isObject(plugin[key])) {
        if (!model2[key])
          Object.assign(model2, { [key]: {} });
        mergeDeep(model2[key], plugin[key]);
      } else {
        Object.assign(model2, { [key]: plugin[key] });
      }
    }
  }
  return model2;
}
function mergeQuick(model2, plugin) {
  for (const key in plugin) {
    if (isUnsafeKey(key))
      continue;
    model2[key] ||= {};
    Object.assign(model2[key], plugin[key]);
  }
  return model2;
}
var addIrregulars = function(model2, conj) {
  const m = model2.two.models || {};
  Object.keys(conj).forEach((k) => {
    if (conj[k].pastTense) {
      if (m.toPast) {
        m.toPast.ex[k] = conj[k].pastTense;
      }
      if (m.fromPast) {
        m.fromPast.ex[conj[k].pastTense] = k;
      }
    }
    if (conj[k].presentTense) {
      if (m.toPresent) {
        m.toPresent.ex[k] = conj[k].presentTense;
      }
      if (m.fromPresent) {
        m.fromPresent.ex[conj[k].presentTense] = k;
      }
    }
    if (conj[k].gerund) {
      if (m.toGerund) {
        m.toGerund.ex[k] = conj[k].gerund;
      }
      if (m.fromGerund) {
        m.fromGerund.ex[conj[k].gerund] = k;
      }
    }
    if (conj[k].comparative) {
      if (m.toComparative) {
        m.toComparative.ex[k] = conj[k].comparative;
      }
      if (m.fromComparative) {
        m.fromComparative.ex[conj[k].comparative] = k;
      }
    }
    if (conj[k].superlative) {
      if (m.toSuperlative) {
        m.toSuperlative.ex[k] = conj[k].superlative;
      }
      if (m.fromSuperlative) {
        m.fromSuperlative.ex[conj[k].superlative] = k;
      }
    }
  });
};
var extend = function(plugin, world, View2, nlp) {
  if (Array.isArray(plugin)) {
    plugin.forEach((p) => extend(p, world, View2, nlp));
    return;
  }
  const { methods: methods3, model: model2, compute: compute2, hooks: hooks2 } = world;
  if (plugin.methods) {
    mergeQuick(methods3, plugin.methods);
  }
  if (plugin.model) {
    mergeDeep(model2, plugin.model);
  }
  if (plugin.irregulars) {
    addIrregulars(model2, plugin.irregulars);
  }
  if (plugin.compute) {
    Object.assign(compute2, plugin.compute);
  }
  if (hooks2) {
    world.hooks = hooks2.concat(plugin.hooks || []);
  }
  if (plugin.api) {
    plugin.api(View2);
  }
  if (plugin.lib) {
    Object.keys(plugin.lib).forEach((k) => nlp[k] = plugin.lib[k]);
  }
  if (plugin.tags) {
    nlp.addTags(plugin.tags);
  }
  if (plugin.words) {
    nlp.addWords(plugin.words);
  }
  if (plugin.frozen) {
    nlp.addWords(plugin.frozen, true);
  }
  if (plugin.mutate) {
    plugin.mutate(world, nlp);
  }
};
var extend_default = extend;

// node_modules/compromise/src/API/debug.js
var env = globalThis.process?.env ?? globalThis.env ?? {};
var debug = { tags: Boolean(env.DEBUG_TAGS) };
var debug_default = debug;

// node_modules/compromise/src/API/_lib.js
var verbose = function(set) {
  const env2 = globalThis.process?.env ?? globalThis.env ?? {};
  debug_default.tags = set === "tagger" || set === true;
  env2.DEBUG_TAGS = debug_default.tags ? true : "";
  env2.DEBUG_MATCH = set === "match" || set === true ? true : "";
  env2.DEBUG_CHUNKS = set === "chunker" || set === true ? true : "";
  return this;
};

// node_modules/compromise/src/API/inputs.js
var isObject2 = (val) => {
  return Object.prototype.toString.call(val) === "[object Object]";
};
var fromJson = function(json) {
  return json.map((o) => {
    return o.terms.map((term) => {
      if (Array.isArray(term.tags)) {
        term.tags = new Set(term.tags);
      }
      return term;
    });
  });
};
var preTokenized = function(arr) {
  return arr.map((a) => {
    return a.map((str) => {
      return {
        text: str,
        normal: str,
        pre: "",
        post: " ",
        tags: new Set
      };
    });
  });
};
var inputs = function(input, View2, world) {
  const { methods: methods3 } = world;
  const doc = new View2([]);
  doc.world = world;
  if (typeof input === "number") {
    input = String(input);
  }
  if (!input) {
    return doc;
  }
  if (typeof input === "string") {
    const document = methods3.one.tokenize.fromString(input, world);
    return new View2(document);
  }
  if (isObject2(input) && input.isView) {
    return new View2(input.document, input.ptrs);
  }
  if (Array.isArray(input)) {
    if (Array.isArray(input[0])) {
      const document2 = preTokenized(input);
      return new View2(document2);
    }
    const document = fromJson(input);
    return new View2(document);
  }
  return doc;
};
var inputs_default = inputs;

// node_modules/compromise/src/nlp.js
var world = { ...world_default };
var nlp = function(input, lex) {
  if (lex) {
    nlp.addWords(lex);
  }
  const doc = inputs_default(input, View_default, world);
  if (input) {
    doc.compute(world.hooks);
  }
  return doc;
};
Object.defineProperty(nlp, "_world", {
  value: world,
  writable: true
});
nlp.tokenize = function(input, lex) {
  const { compute: compute2 } = this._world;
  if (lex) {
    nlp.addWords(lex);
  }
  const doc = inputs_default(input, View_default, world);
  if (compute2.contractions) {
    doc.compute(["alias", "normal", "machine", "contractions"]);
  }
  return doc;
};
nlp.plugin = function(plugin) {
  extend_default(plugin, this._world, View_default, this);
  return this;
};
nlp.extend = nlp.plugin;
nlp.world = function() {
  return this._world;
};
nlp.model = function() {
  return this._world.model;
};
nlp.methods = function() {
  return this._world.methods;
};
nlp.hooks = function() {
  return this._world.hooks;
};
nlp.verbose = verbose;
nlp.version = _version_default;
var nlp_default = nlp;

// node_modules/compromise/src/1-one/cache/methods/cacheDoc.js
var createCache = function(document) {
  const cache = document.map((terms) => {
    const items = new Set;
    terms.forEach((term) => {
      if (term.normal !== "") {
        items.add(term.normal);
      }
      if (term.switch) {
        items.add(`%${term.switch}%`);
      }
      if (term.implicit) {
        items.add(term.implicit);
      }
      if (term.machine) {
        items.add(term.machine);
      }
      if (term.root) {
        items.add(term.root);
      }
      if (term.alias) {
        term.alias.forEach((str) => items.add(str));
      }
      term.tags.forEach((tag) => {
        items.add("#" + tag);
      });
    });
    return items;
  });
  return cache;
};
var cacheDoc_default = createCache;

// node_modules/compromise/src/1-one/cache/methods/index.js
var methods_default2 = {
  one: {
    cacheDoc: cacheDoc_default
  }
};

// node_modules/compromise/src/1-one/cache/api.js
var methods3 = {
  cache: function() {
    this._cache = this.methods.one.cacheDoc(this.document);
    return this;
  },
  uncache: function() {
    this._cache = null;
    return this;
  }
};
var addAPI = function(View2) {
  Object.assign(View2.prototype, methods3);
};
var api_default = addAPI;

// node_modules/compromise/src/1-one/cache/compute.js
var compute_default2 = {
  cache: function(view) {
    view._cache = view.methods.one.cacheDoc(view.document);
  }
};

// node_modules/compromise/src/1-one/cache/plugin.js
var plugin_default = {
  api: api_default,
  compute: compute_default2,
  methods: methods_default2
};

// node_modules/compromise/src/1-one/change/api/case.js
var case_default = {
  toLowerCase: function() {
    this.termList().forEach((t) => {
      t.text = t.text.toLowerCase();
    });
    return this;
  },
  toUpperCase: function() {
    this.termList().forEach((t) => {
      t.text = t.text.toUpperCase();
    });
    return this;
  },
  toTitleCase: function() {
    this.termList().forEach((t) => {
      t.text = t.text.replace(/^ *[a-z\u00C0-\u00FF]/, (x) => x.toUpperCase());
    });
    return this;
  },
  toCamelCase: function() {
    this.docs.forEach((terms) => {
      terms.forEach((t, i) => {
        if (i !== 0) {
          t.text = t.text.replace(/^ *[a-z\u00C0-\u00FF]/, (x) => x.toUpperCase());
        }
        if (i !== terms.length - 1) {
          t.post = "";
        }
      });
    });
    return this;
  }
};

// node_modules/compromise/src/1-one/change/api/lib/insert.js
var isTitleCase = (str) => /^\p{Lu}[\p{Ll}'’]/u.test(str) || /^\p{Lu}$/u.test(str);
var toTitleCase = (str) => str.replace(/^\p{Ll}/u, (x) => x.toUpperCase());
var toLowerCase = (str) => str.replace(/^\p{Lu}/u, (x) => x.toLowerCase());
var spliceArr = (parent, index, child) => {
  child.forEach((term) => term.dirty = true);
  if (parent) {
    parent.splice(index, 0, ...child);
  }
  return parent;
};
var endSpace = function(terms) {
  const hasSpace = / $/;
  const hasDash = /[-–—]/;
  const lastTerm = terms.at(-1);
  if (lastTerm && !hasSpace.test(lastTerm.post) && !hasDash.test(lastTerm.post)) {
    lastTerm.post += " ";
  }
};
var movePunct = (source, end, needle) => {
  const juicy = /[-.?!,;:)–—'"]/g;
  const wasLast = source[end - 1];
  if (!wasLast) {
    return;
  }
  const post = wasLast.post;
  if (juicy.test(post)) {
    const punct = post.match(juicy).join("");
    const last = needle.at(-1);
    last.post = punct + last.post;
    wasLast.post = wasLast.post.replace(juicy, "");
  }
};
var moveTitleCase = function(home, start, needle) {
  const from = home[start];
  if (start !== 0 || !isTitleCase(from.text)) {
    return;
  }
  needle[0].text = toTitleCase(needle[0].text);
  const old = home[start];
  if (old.tags.has("ProperNoun") || old.tags.has("Acronym")) {
    return;
  }
  if (isTitleCase(old.text) && old.text.length > 1) {
    old.text = toLowerCase(old.text);
  }
};
var cleanPrepend = function(home, ptr, needle, document) {
  const [n, start, end] = ptr;
  if (start === 0) {
    endSpace(needle);
  } else if (end === document[n].length) {
    endSpace(needle);
  } else {
    endSpace(needle);
    endSpace([home[ptr[1]]]);
  }
  moveTitleCase(home, start, needle);
  spliceArr(home, start, needle);
};
var cleanAppend = function(home, ptr, needle, document) {
  const [n, , end] = ptr;
  const total = (document[n] || []).length;
  if (end < total) {
    movePunct(home, end, needle);
    endSpace(needle);
  } else if (total === end) {
    endSpace(home);
    movePunct(home, end, needle);
    if (document[n + 1]) {
      needle.at(-1).post += " ";
    }
  }
  spliceArr(home, ptr[2], needle);
  ptr[4] = needle.at(-1).id;
};

// node_modules/compromise/src/1-one/change/compute/uuid.js
var index = 0;
var pad3 = (str) => {
  str = str.length < 3 ? "0" + str : str;
  return str.length < 3 ? "0" + str : str;
};
var toId = function(term) {
  let [n, i] = term.index || [0, 0];
  index += 1;
  index = index > 46655 ? 0 : index;
  n = n > 46655 ? 0 : n;
  i = i > 1294 ? 0 : i;
  let id = pad3(index.toString(36));
  id += pad3(n.toString(36));
  let tx = i.toString(36);
  tx = tx.length < 2 ? "0" + tx : tx;
  id += tx;
  const r = parseInt(Math.random() * 36, 10);
  id += r.toString(36);
  return term.normal + "|" + id.toUpperCase();
};
var uuid_default = toId;

// node_modules/compromise/src/1-one/change/api/insert.js
var expand = function(m) {
  if (m.has("@hasContraction") && typeof m.contractions === "function") {
    const more = m.grow("@hasContraction");
    more.contractions().expand();
  }
};
var addIds = function(terms) {
  terms = terms.map((term) => {
    term.id = uuid_default(term);
    return term;
  });
  return terms;
};
var getTerms = function(input, world2) {
  const { methods: methods4 } = world2;
  if (typeof input === "string") {
    return methods4.one.tokenize.fromString(input, world2)[0];
  }
  if (typeof input === "object" && input.isView) {
    return input.clone().docs[0] || [];
  }
  if (Array.isArray(input)) {
    return Array.isArray(input[0]) ? input[0] : input;
  }
  return [];
};
var insert = function(input, view, prepend) {
  const { document, world: world2 } = view;
  view.uncache();
  const ptrs = view.fullPointer;
  const selfPtrs = view.fullPointer;
  view.forEach((m, i) => {
    const ptr = m.fullPointer[0];
    const [n] = ptr;
    const home = document[n];
    let terms = getTerms(input, world2);
    if (terms.length === 0) {
      return;
    }
    terms = addIds(terms);
    if (prepend) {
      expand(view.update([ptr]).firstTerm());
      cleanPrepend(home, ptr, terms, document);
    } else {
      expand(view.update([ptr]).lastTerm());
      cleanAppend(home, ptr, terms, document);
    }
    if (document[n]?.[ptr[1]]) {
      ptr[3] = document[n][ptr[1]].id;
    }
    selfPtrs[i] = ptr;
    ptr[2] += terms.length;
    ptrs[i] = ptr;
  });
  const doc = view.toView(ptrs);
  view.ptrs = selfPtrs;
  doc.compute(["id", "index", "freeze", "lexicon"]);
  if (doc.world.compute.preTagger) {
    doc.compute("preTagger");
  }
  doc.compute("unfreeze");
  return doc;
};
var fns2 = {
  insertAfter: function(input) {
    return insert(input, this, false);
  },
  insertBefore: function(input) {
    return insert(input, this, true);
  }
};
fns2.append = fns2.insertAfter;
fns2.prepend = fns2.insertBefore;
fns2.insert = fns2.insertAfter;
var insert_default = fns2;

// node_modules/compromise/src/1-one/change/api/replace.js
var dollarStub = /\$[0-9a-z]+/g;
var fns3 = {};
var isTitleCase2 = (str) => /^\p{Lu}[\p{Ll}'’]/u.test(str) || /^\p{Lu}$/u.test(str);
var toTitleCase2 = (str) => str.replace(/^\p{Ll}/u, (x) => x.toUpperCase());
var toLowerCase2 = (str) => str.replace(/^\p{Lu}/u, (x) => x.toLowerCase());
var replaceByFn = function(main, fn, keep) {
  main.forEach((m) => {
    const out = fn(m);
    m.replaceWith(out, keep);
  });
  return main;
};
var subDollarSign = function(input, main) {
  if (typeof input !== "string") {
    return input;
  }
  const groups = main.groups();
  input = input.replace(dollarStub, (a) => {
    const num = a.replace(/\$/, "");
    if (Object.hasOwn(groups, num)) {
      return groups[num].text();
    }
    return a;
  });
  return input;
};
fns3.replaceWith = function(input, keep = {}) {
  let ptrs = this.fullPointer;
  if (keep === true) {
    keep = {
      tags: true,
      case: true,
      possessives: true
    };
  }
  const main = this;
  this.uncache();
  if (typeof input === "function") {
    return replaceByFn(main, input, keep);
  }
  const terms = main.docs[0];
  if (!terms)
    return main;
  const isOriginalPossessive = keep.possessives && terms.at(-1).tags.has("Possessive");
  const isOriginalTitleCase = keep.case && isTitleCase2(terms[0].text);
  input = subDollarSign(input, main);
  const original = this.update(ptrs);
  ptrs = ptrs.map((ptr) => ptr.slice(0, 3));
  let oldTags = (original.docs[0] || []).map((term) => Array.from(term.tags));
  const originalPre = original.docs[0][0].pre;
  const originalPost = original.docs[0].at(-1).post;
  if (typeof input === "string") {
    input = this.fromText(input).compute("id");
  }
  main.insertAfter(input);
  if (original.has("@hasContraction") && main.contractions) {
    const more = main.grow("@hasContraction+");
    more.contractions().expand();
  }
  main.delete(original);
  if (isOriginalPossessive) {
    const tmp = main.docs[0];
    const term = tmp.at(-1);
    if (!term.tags.has("Possessive")) {
      term.text += "'s";
      term.normal += "'s";
      term.tags.add("Possessive");
    }
  }
  if (originalPre && main.docs[0]) {
    main.docs[0][0].pre = originalPre;
  }
  if (originalPost && main.docs[0]) {
    const lastOne = main.docs[0].at(-1);
    if (!lastOne.post.trim()) {
      lastOne.post = originalPost;
    }
  }
  const m = main.toView(ptrs).compute(["index", "freeze", "lexicon"]);
  if (m.world.compute.preTagger) {
    m.compute("preTagger");
  }
  m.compute("unfreeze");
  if (keep.tags) {
    oldTags = oldTags.slice(0, input.wordCount());
    m.terms().forEach((term, i) => {
      term.tagSafe(oldTags[i]);
    });
  }
  if (!m.docs[0] || !m.docs[0][0])
    return m;
  if (keep.case) {
    const transformCase = isOriginalTitleCase ? toTitleCase2 : toLowerCase2;
    m.docs[0][0].text = transformCase(m.docs[0][0].text);
  }
  return m;
};
fns3.replace = function(match, input, keep) {
  if (match && !input) {
    return this.replaceWith(match, keep);
  }
  const m = this.match(match);
  if (!m.found) {
    return this;
  }
  this.soften();
  return m.replaceWith(input, keep);
};
var replace_default = fns3;

// node_modules/compromise/src/1-one/change/api/lib/remove.js
var removeRunBefore = (str, run, following) => {
  let i = 0;
  while (i < str.length) {
    if (!run.includes(str[i])) {
      i++;
      continue;
    }
    const start = i;
    while (i < str.length && run.includes(str[i]))
      i++;
    if (i < str.length && following.includes(str[i])) {
      return str.slice(0, start) + str.slice(i);
    }
  }
  return str;
};
var repairPunct = function(terms, len) {
  const last = terms.length - 1;
  const from = terms[last];
  const to = terms[last - len];
  if (to && from) {
    to.post += from.post;
    to.post = removeRunBefore(to.post, " ", ".?!,;:");
    to.post = removeRunBefore(to.post, ",;:", ".?!");
  }
};
var pluckOut = function(document, nots) {
  nots.forEach((ptr) => {
    const [n, start, end] = ptr;
    const len = end - start;
    if (!document[n]) {
      return;
    }
    if (end === document[n].length && end > 1) {
      repairPunct(document[n], len);
    }
    document[n].splice(start, len);
  });
  for (let i = document.length - 1;i >= 0; i -= 1) {
    if (document[i].length === 0) {
      document.splice(i, 1);
      if (i === document.length && document[i - 1]) {
        const terms = document[i - 1];
        const lastTerm = terms.at(-1);
        if (lastTerm) {
          lastTerm.post = lastTerm.post.trimEnd();
        }
      }
    }
  }
  return document;
};
var remove_default = pluckOut;

// node_modules/compromise/src/1-one/change/api/remove.js
var fixPointers = function(ptrs, gonePtrs) {
  ptrs = ptrs.map((ptr) => {
    const [n] = ptr;
    if (!gonePtrs[n]) {
      return ptr;
    }
    gonePtrs[n].forEach((no) => {
      const len = no[2] - no[1];
      if (ptr[1] <= no[1] && ptr[2] >= no[2]) {
        ptr[2] -= len;
      }
    });
    return ptr;
  });
  ptrs.forEach((ptr, i) => {
    if (ptr[1] === 0 && ptr[2] == 0) {
      for (let n = i + 1;n < ptrs.length; n += 1) {
        ptrs[n][0] -= 1;
        if (ptrs[n][0] < 0) {
          ptrs[n][0] = 0;
        }
      }
    }
  });
  ptrs = ptrs.filter((ptr) => ptr[2] - ptr[1] > 0);
  ptrs = ptrs.map((ptr) => {
    ptr[3] = null;
    ptr[4] = null;
    return ptr;
  });
  return ptrs;
};
var methods4 = {
  remove: function(reg) {
    const { indexN } = this.methods.one.pointer;
    this.uncache();
    let self = this.all();
    let not = this;
    if (reg) {
      self = this;
      not = this.match(reg);
    }
    const isFull = !self.ptrs;
    if (not.has("@hasContraction") && not.contractions) {
      const more = not.grow("@hasContraction");
      more.contractions().expand();
    }
    let ptrs = self.fullPointer;
    const nots = not.fullPointer.reverse();
    const document = remove_default(this.document, nots);
    const gonePtrs = indexN(nots);
    ptrs = fixPointers(ptrs, gonePtrs);
    self.ptrs = ptrs;
    self.document = document;
    self.compute("index");
    if (isFull) {
      self.ptrs = undefined;
    }
    if (!reg) {
      this.ptrs = [];
      return self.none();
    }
    const res = self.toView(ptrs);
    return res;
  }
};
methods4.delete = methods4.remove;
var remove_default2 = methods4;

// node_modules/compromise/src/1-one/change/api/whitespace.js
var methods5 = {
  pre: function(str, concat) {
    if (str === undefined && this.found) {
      return this.docs[0][0].pre;
    }
    this.docs.forEach((terms) => {
      const term = terms[0];
      if (concat === true) {
        term.pre += str;
      } else {
        term.pre = str;
      }
    });
    return this;
  },
  post: function(str, concat) {
    if (str === undefined) {
      const last = this.docs.at(-1);
      return last.at(-1).post;
    }
    this.docs.forEach((terms) => {
      const term = terms.at(-1);
      if (concat === true) {
        term.post += str;
      } else {
        term.post = str;
      }
    });
    return this;
  },
  trim: function() {
    if (!this.found) {
      return this;
    }
    const docs = this.docs;
    const start = docs[0][0];
    start.pre = start.pre.trimStart();
    const last = docs.at(-1);
    const end = last.at(-1);
    end.post = end.post.trimEnd();
    return this;
  },
  hyphenate: function() {
    this.docs.forEach((terms) => {
      terms.forEach((t, i) => {
        if (i !== 0) {
          t.pre = "";
        }
        if (terms[i + 1]) {
          t.post = "-";
        }
      });
    });
    return this;
  },
  dehyphenate: function() {
    const hasHyphen = /[-–—]/;
    this.docs.forEach((terms) => {
      terms.forEach((t) => {
        if (hasHyphen.test(t.post)) {
          t.post = " ";
        }
      });
    });
    return this;
  },
  toQuotations: function(start, end) {
    start ||= `"`;
    end ||= `"`;
    this.docs.forEach((terms) => {
      terms[0].pre = start + terms[0].pre;
      const last = terms.at(-1);
      last.post = end + last.post;
    });
    return this;
  },
  toParentheses: function(start, end) {
    start ||= `(`;
    end ||= `)`;
    this.docs.forEach((terms) => {
      terms[0].pre = start + terms[0].pre;
      const last = terms.at(-1);
      last.post = end + last.post;
    });
    return this;
  }
};
methods5.deHyphenate = methods5.dehyphenate;
methods5.toQuotation = methods5.toQuotations;
var whitespace_default = methods5;

// node_modules/compromise/src/1-one/change/api/lib/_sort.js
var alpha = (a, b) => {
  if (a.normal < b.normal) {
    return -1;
  }
  if (a.normal > b.normal) {
    return 1;
  }
  return 0;
};
var length = (a, b) => {
  const left = a.normal.trim().length;
  const right = b.normal.trim().length;
  if (left < right) {
    return 1;
  }
  if (left > right) {
    return -1;
  }
  return 0;
};
var wordCount = (a, b) => {
  if (a.words < b.words) {
    return 1;
  }
  if (a.words > b.words) {
    return -1;
  }
  return 0;
};
var sequential = (a, b) => {
  if (a[0] < b[0]) {
    return 1;
  }
  if (a[0] > b[0]) {
    return -1;
  }
  return a[1] > b[1] ? 1 : -1;
};
var byFreq = function(arr) {
  const counts = Object.create(null);
  arr.forEach((o) => {
    counts[o.normal] ??= 0;
    counts[o.normal] += 1;
  });
  arr.sort((a, b) => {
    const left = counts[a.normal];
    const right = counts[b.normal];
    if (left < right) {
      return 1;
    }
    if (left > right) {
      return -1;
    }
    return 0;
  });
  return arr;
};
var _sort_default = { alpha, length, wordCount, sequential, byFreq };

// node_modules/compromise/src/1-one/change/api/sort.js
var seqNames = new Set(["index", "sequence", "seq", "sequential", "chron", "chronological"]);
var freqNames = new Set(["freq", "frequency", "topk", "repeats"]);
var alphaNames = new Set(["alpha", "alphabetical"]);
var customSort = function(view, fn) {
  let ptrs = view.fullPointer;
  ptrs = ptrs.sort((a, b) => {
    a = view.update([a]);
    b = view.update([b]);
    return fn(a, b);
  });
  view.ptrs = ptrs;
  return view;
};
var sort = function(input) {
  const { docs, pointer } = this;
  this.uncache();
  if (typeof input === "function") {
    return customSort(this, input);
  }
  input ||= "alpha";
  const ptrs = pointer || docs.map((_d, n) => [n]);
  let arr = docs.map((terms, n) => {
    return {
      index: n,
      words: terms.length,
      normal: terms.map((t) => t.machine || t.normal || "").join(" "),
      pointer: ptrs[n]
    };
  });
  if (seqNames.has(input)) {
    input = "sequential";
  }
  if (alphaNames.has(input)) {
    input = "alpha";
  }
  if (freqNames.has(input)) {
    arr = _sort_default.byFreq(arr);
    return this.update(arr.map((o) => o.pointer));
  }
  if (typeof _sort_default[input] === "function") {
    arr = arr.sort(_sort_default[input]);
    return this.update(arr.map((o) => o.pointer));
  }
  return this;
};
var reverse = function() {
  let ptrs = this.pointer || this.docs.map((_d, n) => [n]);
  ptrs = [].concat(ptrs);
  ptrs = ptrs.reverse();
  if (this._cache) {
    this._cache = this._cache.reverse();
  }
  return this.update(ptrs);
};
var unique = function() {
  const already = new Set;
  const res = this.filter((m) => {
    const txt = m.text("machine");
    if (already.has(txt)) {
      return false;
    }
    already.add(txt);
    return true;
  });
  return res;
};
var sort_default = { unique, reverse, sort };

// node_modules/compromise/src/1-one/change/api/concat.js
var combineDocs = function(homeDocs, inputDocs) {
  if (homeDocs.length > 0) {
    const end = homeDocs.at(-1);
    const last = end.at(-1);
    if (/ /.test(last.post) === false) {
      last.post += " ";
    }
  }
  homeDocs = homeDocs.concat(inputDocs);
  return homeDocs;
};
var combineViews = function(home, input) {
  if (home.document === input.document) {
    const ptrs2 = home.fullPointer.concat(input.fullPointer);
    return home.toView(ptrs2).compute("index");
  }
  const ptrs = input.fullPointer;
  ptrs.forEach((a) => {
    a[0] += home.document.length;
  });
  home.document = combineDocs(home.document, input.docs);
  return home.all();
};
var concat_default = {
  concat: function(input) {
    if (typeof input === "string") {
      const more = this.fromText(input);
      if (!this.found || !this.ptrs) {
        this.document = this.document.concat(more.document);
      } else {
        const ptrs = this.fullPointer;
        const at = ptrs.at(-1)[0];
        this.document.splice(at, 0, ...more.document);
      }
      return this.all().compute("index");
    }
    if (typeof input === "object" && input.isView) {
      return combineViews(this, input);
    }
    if (Array.isArray(input)) {
      const docs = combineDocs(this.document, input);
      this.document = docs;
      return this.all();
    }
    return this;
  }
};

// node_modules/compromise/src/1-one/change/api/harden.js
var harden = function() {
  this.ptrs = this.fullPointer;
  return this;
};
var soften = function() {
  let ptr = this.ptrs;
  if (!ptr || ptr.length === 0) {
    return this;
  }
  ptr = ptr.map((a) => a.slice(0, 3));
  this.ptrs = ptr;
  return this;
};
var harden_default = { harden, soften };

// node_modules/compromise/src/1-one/change/api/index.js
var methods6 = { ...case_default, ...insert_default, ...replace_default, ...remove_default2, ...whitespace_default, ...sort_default, ...concat_default, ...harden_default };
var addAPI2 = function(View2) {
  Object.assign(View2.prototype, methods6);
};
var api_default2 = addAPI2;

// node_modules/compromise/src/1-one/change/compute/index.js
var compute2 = {
  id: function(view) {
    const docs = view.docs;
    for (let n = 0;n < docs.length; n += 1) {
      for (let i = 0;i < docs[n].length; i += 1) {
        const term = docs[n][i];
        term.id ||= uuid_default(term);
      }
    }
  }
};
var compute_default3 = compute2;

// node_modules/compromise/src/1-one/change/plugin.js
var plugin_default2 = {
  api: api_default2,
  compute: compute_default3
};

// node_modules/compromise/src/1-one/contraction-one/model/contractions.js
var contractions_default = [
  { word: "@", out: ["at"] },
  { word: "arent", out: ["are", "not"] },
  { word: "alot", out: ["a", "lot"] },
  { word: "brb", out: ["be", "right", "back"] },
  { word: "cannot", out: ["can", "not"] },
  { word: "dun", out: ["do", "not"] },
  { word: "can't", out: ["can", "not"] },
  { word: "shan't", out: ["should", "not"] },
  { word: "won't", out: ["will", "not"] },
  { word: "that's", out: ["that", "is"] },
  { word: "what's", out: ["what", "is"] },
  { word: "let's", out: ["let", "us"] },
  { word: "dunno", out: ["do", "not", "know"] },
  { word: "gonna", out: ["going", "to"] },
  { word: "gotta", out: ["have", "got", "to"] },
  { word: "gimme", out: ["give", "me"] },
  { word: "outta", out: ["out", "of"] },
  { word: "tryna", out: ["trying", "to"] },
  { word: "gtg", out: ["got", "to", "go"] },
  { word: "im", out: ["i", "am"] },
  { word: "imma", out: ["I", "will"] },
  { word: "imo", out: ["in", "my", "opinion"] },
  { word: "irl", out: ["in", "real", "life"] },
  { word: "ive", out: ["i", "have"] },
  { word: "rn", out: ["right", "now"] },
  { word: "tbh", out: ["to", "be", "honest"] },
  { word: "wanna", out: ["want", "to"] },
  { word: `c'mere`, out: ["come", "here"] },
  { word: `c'mon`, out: ["come", "on"] },
  { word: "shoulda", out: ["should", "have"] },
  { word: "coulda", out: ["coulda", "have"] },
  { word: "woulda", out: ["woulda", "have"] },
  { word: "musta", out: ["must", "have"] },
  { word: "tis", out: ["it", "is"] },
  { word: "twas", out: ["it", "was"] },
  { word: `y'know`, out: ["you", "know"] },
  { word: "ne'er", out: ["never"] },
  { word: "o'er", out: ["over"] },
  { after: "ll", out: ["will"] },
  { after: "ve", out: ["have"] },
  { after: "re", out: ["are"] },
  { after: "m", out: ["am"] },
  { before: "c", out: ["ce"] },
  { before: "m", out: ["me"] },
  { before: "n", out: ["ne"] },
  { before: "qu", out: ["que"] },
  { before: "s", out: ["se"] },
  { before: "t", out: ["tu"] },
  { word: "shouldnt", out: ["should", "not"] },
  { word: "couldnt", out: ["could", "not"] },
  { word: "wouldnt", out: ["would", "not"] },
  { word: "hasnt", out: ["has", "not"] },
  { word: "wasnt", out: ["was", "not"] },
  { word: "isnt", out: ["is", "not"] },
  { word: "cant", out: ["can", "not"] },
  { word: "dont", out: ["do", "not"] },
  { word: "wont", out: ["will", "not"] },
  { word: "howd", out: ["how", "did"] },
  { word: "whatd", out: ["what", "did"] },
  { word: "whend", out: ["when", "did"] },
  { word: "whered", out: ["where", "did"] }
];

// node_modules/compromise/src/1-one/contraction-one/model/number-suffix.js
var t = true;
var number_suffix_default = {
  st: t,
  nd: t,
  rd: t,
  th: t,
  am: t,
  pm: t,
  max: t,
  "°": t,
  s: t,
  e: t,
  er: t,
  "ère": t,
  "ème": t
};

// node_modules/compromise/src/1-one/contraction-one/model/index.js
var model_default = {
  one: {
    contractions: contractions_default,
    numberSuffixes: number_suffix_default
  }
};

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/_splice.js
var insertContraction = function(document, point, words) {
  const [n, w] = point;
  if (!words || words.length === 0) {
    return;
  }
  words = words.map((word, i) => {
    word.implicit = word.text;
    word.machine = word.text;
    word.pre = "";
    word.post = "";
    word.text = "";
    word.normal = "";
    word.index = [n, w + i];
    return word;
  });
  if (words[0]) {
    words[0].pre = document[n][w].pre;
    words[words.length - 1].post = document[n][w].post;
    words[0].text = document[n][w].text;
    words[0].normal = document[n][w].normal;
  }
  document[n].splice(w, 1, ...words);
};
var _splice_default = insertContraction;

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/apostrophe-d.js
var hasContraction = /'/;
var alwaysDid = new Set([
  "what",
  "how",
  "when",
  "where",
  "why"
]);
var useWould = new Set([
  "be",
  "go",
  "start",
  "think",
  "need"
]);
var useHad = new Set([
  "been",
  "gone"
]);
var _apostropheD = function(terms, i) {
  const before = terms[i].normal.split(hasContraction)[0];
  if (alwaysDid.has(before)) {
    return [before, "did"];
  }
  if (terms[i + 1]) {
    if (useHad.has(terms[i + 1].normal)) {
      return [before, "had"];
    }
    if (useWould.has(terms[i + 1].normal)) {
      return [before, "would"];
    }
  }
  return null;
};
var apostrophe_d_default = _apostropheD;

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/apostrophe-t.js
var apostropheT = function(terms, i) {
  if (terms[i].normal === "ain't" || terms[i].normal === "aint") {
    return null;
  }
  const before = terms[i].normal.replace(/n't/, "");
  return [before, "not"];
};
var apostrophe_t_default = apostropheT;

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/french.js
var hasContraction2 = /'/;
var isFeminine = /(e|é|aison|sion|tion)$/;
var isMasculine = /(age|isme|acle|ege|oire)$/;
var preL = (terms, i) => {
  const after = terms[i].normal.split(hasContraction2)[1];
  if (after && after.endsWith("e")) {
    return ["la", after];
  }
  return ["le", after];
};
var preD = (terms, i) => {
  const after = terms[i].normal.split(hasContraction2)[1];
  if (after && isFeminine.test(after) && !isMasculine.test(after)) {
    return ["du", after];
  } else if (after && after.endsWith("s")) {
    return ["des", after];
  }
  return ["de", after];
};
var preJ = (terms, i) => {
  const after = terms[i].normal.split(hasContraction2)[1];
  return ["je", after];
};
var french_default = {
  preJ,
  preL,
  preD
};

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/number-range.js
var isRange = /^([0-9.]{1,4}[a-z]{0,2}) ?[-–—] ?([0-9]{1,4}[a-z]{0,2})$/i;
var timeRange = /^([0-9]{1,2}(:[0-9][0-9])?(am|pm)?) ?[-–—] ?([0-9]{1,2}(:[0-9][0-9])?(am|pm)?)$/i;
var phoneNum = /^[0-9]{3}-[0-9]{4}$/;
var numberRange = function(terms, i) {
  const term = terms[i];
  let parts = term.text.match(isRange);
  if (parts !== null) {
    if (term.tags.has("PhoneNumber") === true || phoneNum.test(term.text)) {
      return null;
    }
    return [parts[1], "to", parts[2]];
  } else {
    parts = term.text.match(timeRange);
    if (parts !== null) {
      return [parts[1], "to", parts[4]];
    }
  }
  return null;
};
var number_range_default = numberRange;

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/number-unit.js
var numUnit = /^([+-]?[0-9][.,0-9]*)([a-z°²³µ/]+)$/;
var numberUnit = function(terms, i, world2) {
  const notUnit = world2.model.one.numberSuffixes || {};
  const term = terms[i];
  const parts = term.text.match(numUnit);
  if (parts !== null) {
    const unit = parts[2].toLowerCase().trim();
    if (Object.hasOwn(notUnit, unit)) {
      return null;
    }
    return [parts[1], unit];
  }
  return null;
};
var number_unit_default = numberUnit;

// node_modules/compromise/src/1-one/contraction-one/compute/contractions/index.js
var byApostrophe = /'/;
var numDash = /^[0-9][^-–—]*[-–—].*?[0-9]/;
var reTag = function(terms, view, start, len) {
  const tmp = view.update();
  tmp.document = [terms];
  let end = start + len;
  if (start > 0) {
    start -= 1;
  }
  if (terms[end]) {
    end += 1;
  }
  tmp.ptrs = [[0, start, end]];
};
var byEnd = {
  t: (terms, i) => apostrophe_t_default(terms, i),
  d: (terms, i) => apostrophe_d_default(terms, i)
};
var byStart = {
  j: (terms, i) => french_default.preJ(terms, i),
  l: (terms, i) => french_default.preL(terms, i),
  d: (terms, i) => french_default.preD(terms, i)
};
var knownOnes = function(list, term, before, after) {
  for (let i = 0;i < list.length; i += 1) {
    const o = list[i];
    if (o.word === term.normal) {
      return o.out;
    } else if (after !== null && after === o.after) {
      return [before].concat(o.out);
    } else if (before !== null && before === o.before && after && after.length > 2) {
      return o.out.concat(after);
    }
  }
  return null;
};
var toDocs = function(words, view) {
  const doc = view.fromText(words.join(" "));
  doc.compute(["id", "alias"]);
  return doc.docs[0];
};
var thereHas = function(terms, i) {
  for (let k = i + 1;k < 5; k += 1) {
    if (!terms[k]) {
      break;
    }
    if (terms[k].normal === "been") {
      return ["there", "has"];
    }
  }
  return ["there", "is"];
};
var contractions = (view) => {
  const { world: world2, document } = view;
  const { model: model2, methods: methods7 } = world2;
  const list = model2.one.contractions || [];
  document.forEach((terms, n) => {
    for (let i = terms.length - 1;i >= 0; i -= 1) {
      let before = null;
      let after = null;
      if (byApostrophe.test(terms[i].normal) === true) {
        const res = terms[i].normal.split(byApostrophe);
        before = res[0];
        after = res[1];
      }
      let words = knownOnes(list, terms[i], before, after);
      if (!words && Object.hasOwn(byEnd, after)) {
        words = byEnd[after](terms, i, world2);
      }
      if (!words && Object.hasOwn(byStart, before)) {
        words = byStart[before](terms, i);
      }
      if (before === "there" && after === "s") {
        words = thereHas(terms, i);
      }
      if (words) {
        words = toDocs(words, view);
        _splice_default(document, [n, i], words);
        reTag(document[n], view, i, words.length);
        continue;
      }
      if (numDash.test(terms[i].normal)) {
        words = number_range_default(terms, i);
        if (words) {
          words = toDocs(words, view);
          _splice_default(document, [n, i], words);
          methods7.one.setTag(words, "NumberRange", world2);
          if (words[2] && words[2].tags.has("Time")) {
            methods7.one.setTag([words[0]], "Time", world2, null, "time-range");
          }
          reTag(document[n], view, i, words.length);
        }
        continue;
      }
      words = number_unit_default(terms, i, world2);
      if (words) {
        words = toDocs(words, view);
        _splice_default(document, [n, i], words);
        methods7.one.setTag([words[1]], "Unit", world2, null, "contraction-unit");
      }
    }
  });
};
var contractions_default2 = contractions;

// node_modules/compromise/src/1-one/contraction-one/compute/index.js
var compute_default4 = { contractions: contractions_default2 };

// node_modules/compromise/src/1-one/contraction-one/plugin.js
var plugin = {
  model: model_default,
  compute: compute_default4,
  hooks: ["contractions"]
};
var plugin_default3 = plugin;

// node_modules/compromise/src/1-one/freeze/compute.js
var freeze = function(view) {
  const world2 = view.world;
  const { model: model2, methods: methods7 } = view.world;
  const setTag = methods7.one.setTag;
  const { frozenLex } = model2.one;
  const multi = model2.one._multiCache || {};
  view.docs.forEach((terms) => {
    for (let i = 0;i < terms.length; i += 1) {
      const t2 = terms[i];
      const word = t2.machine || t2.normal;
      if (multi[word] !== undefined && terms[i + 1]) {
        const end = i + multi[word] - 1;
        for (let k = end;k > i; k -= 1) {
          const words = terms.slice(i, k + 1);
          const str = words.map((term) => term.machine || term.normal).join(" ");
          if (Object.hasOwn(frozenLex, str) === true) {
            setTag(words, frozenLex[str], world2, false, "1-frozen-multi-lexicon");
            words.forEach((term) => term.frozen = true);
            continue;
          }
        }
      }
      if (frozenLex[word] !== undefined && Object.hasOwn(frozenLex, word)) {
        setTag([t2], frozenLex[word], world2, false, "1-freeze-lexicon");
        t2.frozen = true;
        continue;
      }
    }
  });
};
var unfreeze = function(view) {
  view.docs.forEach((ts) => {
    ts.forEach((term) => {
      delete term.frozen;
    });
  });
  return view;
};
var compute_default5 = { frozen: freeze, freeze, unfreeze };

// node_modules/compromise/src/1-one/freeze/debug.js
var blue = (str) => "\x1B[34m" + str + "\x1B[0m";
var dim = (str) => "\x1B[3m\x1B[2m" + str + "\x1B[0m";
var debug2 = function(view) {
  view.docs.forEach((terms) => {
    console.log(blue(`
  ┌─────────`));
    terms.forEach((t2) => {
      let str = `  ${dim("│")}  `;
      const txt = t2.implicit || t2.text || "-";
      if (t2.frozen === true) {
        str += `${blue(txt)} ❄️`;
      } else {
        str += dim(txt);
      }
      console.log(str);
    });
  });
};
var debug_default2 = debug2;

// node_modules/compromise/src/1-one/freeze/plugin.js
var plugin_default4 = {
  compute: compute_default5,
  mutate: (world2) => {
    const methods7 = world2.methods.one;
    methods7.termMethods.isFrozen = (term) => term.frozen === true;
    methods7.debug.freeze = debug_default2;
    methods7.debug.frozen = debug_default2;
  },
  api: function(View2) {
    View2.prototype.freeze = function() {
      this.docs.forEach((ts) => {
        ts.forEach((term) => {
          term.frozen = true;
        });
      });
      return this;
    };
    View2.prototype.unfreeze = function() {
      this.compute("unfreeze");
    };
    View2.prototype.isFrozen = function() {
      return this.match("@isFrozen+");
    };
  },
  hooks: ["freeze"]
};

// node_modules/compromise/src/1-one/lexicon/compute/multi-word.js
var multiWord = function(terms, start_i, world2) {
  const { model: model2, methods: methods7 } = world2;
  const setTag = methods7.one.setTag;
  const multi = model2.one._multiCache || {};
  const { lexicon } = model2.one || {};
  const t2 = terms[start_i];
  const word = t2.machine || t2.normal;
  if (multi[word] !== undefined && terms[start_i + 1]) {
    const end = start_i + multi[word] - 1;
    for (let i = end;i > start_i; i -= 1) {
      const words = terms.slice(start_i, i + 1);
      if (words.length <= 1) {
        return false;
      }
      const str = words.map((term) => term.machine || term.normal).join(" ");
      if (Object.hasOwn(lexicon, str) === true) {
        const tag = lexicon[str];
        if (tag && tag.includes("PhrasalVerb") && words[words.length - 1].post === "-") {
          continue;
        }
        setTag(words, tag, world2, false, "1-multi-lexicon");
        if (tag && tag.length === 2 && (tag[0] === "PhrasalVerb" || tag[1] === "PhrasalVerb")) {
          setTag([words[1]], "Particle", world2, false, "1-phrasal-particle");
        }
        return true;
      }
    }
    return false;
  }
  return null;
};
var multi_word_default = multiWord;

// node_modules/compromise/src/1-one/lexicon/compute/single-word.js
var prefix = /^(under|over|mis|re|un|dis|semi|pre|post)-?/;
var allowPrefix = new Set(["Verb", "Infinitive", "PastTense", "Gerund", "PresentTense", "Adjective", "Participle"]);
var checkLexicon = function(terms, i, world2) {
  const { model: model2, methods: methods7 } = world2;
  const setTag = methods7.one.setTag;
  const { lexicon } = model2.one;
  const t2 = terms[i];
  const word = t2.machine || t2.normal;
  if (lexicon[word] !== undefined && Object.hasOwn(lexicon, word)) {
    setTag([t2], lexicon[word], world2, false, "1-lexicon");
    return true;
  }
  if (t2.alias) {
    const found = t2.alias.find((str) => Object.hasOwn(lexicon, str));
    if (found) {
      setTag([t2], lexicon[found], world2, false, "1-lexicon-alias");
      return true;
    }
  }
  if (prefix.test(word) === true) {
    const stem = word.replace(prefix, "");
    if (Object.hasOwn(lexicon, stem) && stem.length > 3) {
      if (allowPrefix.has(lexicon[stem])) {
        setTag([t2], lexicon[stem], world2, false, "1-lexicon-prefix");
        return true;
      }
    }
  }
  return null;
};
var single_word_default = checkLexicon;

// node_modules/compromise/src/1-one/lexicon/compute/index.js
var lexicon = function(view) {
  const world2 = view.world;
  view.docs.forEach((terms) => {
    for (let i = 0;i < terms.length; i += 1) {
      if (terms[i].tags.size === 0) {
        let found = null;
        found ||= multi_word_default(terms, i, world2);
        found ||= single_word_default(terms, i, world2);
      }
    }
  });
};
var compute_default6 = {
  lexicon
};

// node_modules/compromise/src/1-one/lexicon/methods/expand.js
var expand2 = function(words) {
  const lex = {};
  const _multi = {};
  Object.keys(words).forEach((word) => {
    const tag = words[word];
    word = word.toLowerCase().trim();
    word = word.replace(/'s\b/, "");
    const split = word.split(/ /);
    if (split.length > 1) {
      if (_multi[split[0]] === undefined || split.length > _multi[split[0]]) {
        _multi[split[0]] = split.length;
      }
    }
    lex[word] ||= tag;
  });
  delete lex[""];
  delete lex[null];
  delete lex[" "];
  return { lex, _multi };
};
var expand_default = expand2;

// node_modules/compromise/src/1-one/lexicon/methods/index.js
var methods_default3 = {
  one: {
    expandLexicon: expand_default
  }
};

// node_modules/compromise/src/1-one/lexicon/lib.js
var addWords = function(words, isFrozen = false) {
  const world2 = this.world();
  const { methods: methods7, model: model2 } = world2;
  if (!words) {
    return;
  }
  Object.keys(words).forEach((k) => {
    if (typeof words[k] === "string" && words[k].startsWith("#")) {
      words[k] = words[k].replace(/^#/, "");
    }
  });
  if (isFrozen === true) {
    const { lex: lex2, _multi: _multi2 } = methods7.one.expandLexicon(words, world2);
    Object.assign(model2.one._multiCache, _multi2);
    Object.assign(model2.one.frozenLex, lex2);
    return;
  }
  if (methods7.two.expandLexicon) {
    const { lex: lex2, _multi: _multi2 } = methods7.two.expandLexicon(words, world2);
    Object.assign(model2.one.lexicon, lex2);
    Object.assign(model2.one._multiCache, _multi2);
  }
  const { lex, _multi } = methods7.one.expandLexicon(words, world2);
  Object.assign(model2.one.lexicon, lex);
  Object.assign(model2.one._multiCache, _multi);
};
var lib_default = { addWords };

// node_modules/compromise/src/1-one/lexicon/plugin.js
var model2 = {
  one: {
    lexicon: {},
    _multiCache: {},
    frozenLex: {}
  }
};
var plugin_default5 = {
  model: model2,
  methods: methods_default3,
  compute: compute_default6,
  lib: lib_default,
  hooks: ["lexicon"]
};

// node_modules/compromise/src/1-one/lookup/api/buildTrie/index.js
var tokenize = function(phrase, world2) {
  const { methods: methods7, model: model3 } = world2;
  const terms = methods7.one.tokenize.splitTerms(phrase, model3).map((t2) => methods7.one.tokenize.splitWhitespace(t2, model3));
  return terms.map((term) => term.text.toLowerCase());
};
var buildTrie = function(phrases, world2) {
  const goNext = [{}];
  const endAs = [null];
  const failTo = [0];
  const xs = [];
  let n = 0;
  phrases.forEach(function(phrase) {
    let curr = 0;
    const words = tokenize(phrase, world2);
    for (let i = 0;i < words.length; i++) {
      const word = words[i];
      if (goNext[curr] && Object.hasOwn(goNext[curr], word)) {
        curr = goNext[curr][word];
      } else {
        n++;
        goNext[curr][word] = n;
        goNext[n] = {};
        curr = n;
        endAs[n] = null;
      }
    }
    endAs[curr] = [words.length];
  });
  for (const word in goNext[0]) {
    n = goNext[0][word];
    failTo[n] = 0;
    xs.push(n);
  }
  while (xs.length > 0) {
    const r = xs.shift();
    const keys = Object.keys(goNext[r]);
    for (let i = 0;i < keys.length; i += 1) {
      const word = keys[i];
      const s = goNext[r][word];
      xs.push(s);
      n = failTo[r];
      while (n > 0 && !Object.hasOwn(goNext[n], word)) {
        n = failTo[n];
      }
      if (Object.hasOwn(goNext, n)) {
        const fs = goNext[n][word];
        failTo[s] = fs;
        if (endAs[fs]) {
          endAs[s] ||= [];
          endAs[s] = endAs[s].concat(endAs[fs]);
        }
      } else {
        failTo[s] = 0;
      }
    }
  }
  return { goNext, endAs, failTo };
};
var buildTrie_default = buildTrie;

// node_modules/compromise/src/1-one/lookup/api/scan.js
var scanWords = function(terms, trie, opts) {
  let n = 0;
  const results = [];
  for (let i = 0;i < terms.length; i++) {
    const word = terms[i][opts.form] || terms[i].normal;
    while (n > 0 && (trie.goNext[n] === undefined || !Object.hasOwn(trie.goNext[n], word))) {
      n = trie.failTo[n] || 0;
    }
    if (!Object.hasOwn(trie.goNext[n], word)) {
      continue;
    }
    n = trie.goNext[n][word];
    if (trie.endAs[n]) {
      const arr = trie.endAs[n];
      for (let o = 0;o < arr.length; o++) {
        const len = arr[o];
        const term = terms[i - len + 1];
        const [no, start] = term.index;
        results.push([no, start, start + len, term.id]);
      }
    }
  }
  return results;
};
var cacheMiss = function(words, cache) {
  for (let i = 0;i < words.length; i += 1) {
    if (cache.has(words[i]) === true) {
      return false;
    }
  }
  return true;
};
var scan = function(view, trie, opts) {
  let results = [];
  opts.form ||= "normal";
  const docs = view.docs;
  if (!trie.goNext || !trie.goNext[0]) {
    console.error("Compromise invalid lookup trie");
    return view.none();
  }
  const firstWords = Object.keys(trie.goNext[0]);
  for (let i = 0;i < docs.length; i++) {
    if (view._cache && view._cache[i] && cacheMiss(firstWords, view._cache[i]) === true) {
      continue;
    }
    const terms = docs[i];
    const found = scanWords(terms, trie, opts);
    if (found.length > 0) {
      results = results.concat(found);
    }
  }
  return view.update(results);
};
var scan_default = scan;

// node_modules/compromise/src/1-one/lookup/api/index.js
var isObject3 = (val) => {
  return Object.prototype.toString.call(val) === "[object Object]";
};
function api_default3(View2) {
  View2.prototype.lookup = function(input, opts = {}) {
    if (!input) {
      return this.none();
    }
    if (typeof input === "string") {
      input = [input];
    }
    const trie = isObject3(input) ? input : buildTrie_default(input, this.world);
    let res = scan_default(this, trie, opts);
    res = res.settle();
    return res;
  };
}

// node_modules/compromise/src/1-one/lookup/api/buildTrie/compress.js
var truncate = (list, val) => {
  for (let i = list.length - 1;i >= 0; i -= 1) {
    if (list[i] !== val) {
      list = list.slice(0, i + 1);
      return list;
    }
  }
  return list;
};
var compress = function(trie) {
  trie.goNext = trie.goNext.map((o) => {
    if (Object.keys(o).length === 0) {
      return;
    }
    return o;
  });
  trie.goNext = truncate(trie.goNext, undefined);
  trie.failTo = truncate(trie.failTo, 0);
  trie.endAs = truncate(trie.endAs, null);
  return trie;
};
var compress_default = compress;

// node_modules/compromise/src/1-one/lookup/plugin.js
var lib = {
  buildTrie: function(input) {
    const trie = buildTrie_default(input, this.world());
    return compress_default(trie);
  }
};
lib.compile = lib.buildTrie;
var plugin_default6 = {
  api: api_default3,
  lib
};

// node_modules/compromise/src/1-one/match/api/_lib.js
var relPointer = function(ptrs, parent) {
  if (!parent) {
    return ptrs;
  }
  ptrs.forEach((ptr) => {
    const n = ptr[0];
    if (parent[n]) {
      ptr[0] = parent[n][0];
      ptr[1] += parent[n][1];
      ptr[2] += parent[n][1];
    }
  });
  return ptrs;
};
var fixPointers2 = function(res, parent) {
  let { ptrs } = res;
  const { byGroup } = res;
  ptrs = relPointer(ptrs, parent);
  Object.keys(byGroup).forEach((k) => {
    byGroup[k] = relPointer(byGroup[k], parent);
  });
  return { ptrs, byGroup };
};
var parseRegs = function(regs, opts, world2) {
  const one = world2.methods.one;
  if (typeof regs === "number") {
    regs = String(regs);
  }
  if (typeof regs === "string") {
    regs = one.killUnicode(regs, world2);
    regs = one.parseMatch(regs, opts, world2);
  }
  return regs;
};
var isObject4 = (val) => {
  return Object.prototype.toString.call(val) === "[object Object]";
};
var isView = (val) => val && isObject4(val) && val.isView === true;
var isNet = (val) => val && isObject4(val) && val.isNet === true;

// node_modules/compromise/src/1-one/match/api/match.js
var match = function(regs, group, opts) {
  const one = this.methods.one;
  if (isView(regs)) {
    return this.intersection(regs);
  }
  if (isNet(regs)) {
    return this.sweep(regs, { tagger: false }).view.settle();
  }
  regs = parseRegs(regs, opts, this.world);
  const todo = { regs, group };
  const res = one.match(this.docs, todo, this._cache);
  const { ptrs, byGroup } = fixPointers2(res, this.fullPointer);
  const view = this.toView(ptrs);
  view._groups = byGroup;
  return view;
};
var matchOne = function(regs, group, opts) {
  const one = this.methods.one;
  if (isView(regs)) {
    return this.intersection(regs).eq(0);
  }
  if (isNet(regs)) {
    return this.sweep(regs, { tagger: false, matchOne: true }).view;
  }
  regs = parseRegs(regs, opts, this.world);
  const todo = { regs, group, justOne: true };
  const res = one.match(this.docs, todo, this._cache);
  const { ptrs, byGroup } = fixPointers2(res, this.fullPointer);
  const view = this.toView(ptrs);
  view._groups = byGroup;
  return view;
};
var has = function(regs, group, opts) {
  const one = this.methods.one;
  if (isView(regs)) {
    const ptrs2 = this.intersection(regs).fullPointer;
    return ptrs2.length > 0;
  }
  if (isNet(regs)) {
    return this.sweep(regs, { tagger: false }).view.found;
  }
  regs = parseRegs(regs, opts, this.world);
  const todo = { regs, group, justOne: true };
  const ptrs = one.match(this.docs, todo, this._cache).ptrs;
  return ptrs.length > 0;
};
var ifFn = function(regs, group, opts) {
  const one = this.methods.one;
  if (isView(regs)) {
    return this.filter((m) => m.intersection(regs).found);
  }
  if (isNet(regs)) {
    const m = this.sweep(regs, { tagger: false }).view.settle();
    return this.if(m);
  }
  regs = parseRegs(regs, opts, this.world);
  const todo = { regs, group, justOne: true };
  let ptrs = this.fullPointer;
  const cache = this._cache || [];
  ptrs = ptrs.filter((ptr, i) => {
    const m = this.update([ptr]);
    const res = one.match(m.docs, todo, cache[i]).ptrs;
    return res.length > 0;
  });
  const view = this.update(ptrs);
  if (this._cache) {
    view._cache = ptrs.map((ptr) => cache[ptr[0]]);
  }
  return view;
};
var ifNo = function(regs, group, opts) {
  const { methods: methods7 } = this;
  const one = methods7.one;
  if (isView(regs)) {
    return this.filter((m) => !m.intersection(regs).found);
  }
  if (isNet(regs)) {
    const m = this.sweep(regs, { tagger: false }).view.settle();
    return this.ifNo(m);
  }
  regs = parseRegs(regs, opts, this.world);
  const cache = this._cache || [];
  const view = this.filter((m, i) => {
    const todo = { regs, group, justOne: true };
    const ptrs = one.match(m.docs, todo, cache[i]).ptrs;
    return ptrs.length === 0;
  });
  if (this._cache) {
    view._cache = view.ptrs.map((ptr) => cache[ptr[0]]);
  }
  return view;
};
var match_default = { matchOne, match, has, if: ifFn, ifNo };

// node_modules/compromise/src/1-one/match/api/lookaround.js
var before = function(regs, group, opts) {
  const { indexN } = this.methods.one.pointer;
  const pre = [];
  const byN = indexN(this.fullPointer);
  Object.keys(byN).forEach((k) => {
    const first = byN[k].sort((a, b) => a[1] > b[1] ? 1 : -1)[0];
    if (first[1] > 0) {
      pre.push([first[0], 0, first[1]]);
    }
  });
  const preWords = this.toView(pre);
  if (!regs) {
    return preWords;
  }
  return preWords.match(regs, group, opts);
};
var after = function(regs, group, opts) {
  const { indexN } = this.methods.one.pointer;
  const post = [];
  const byN = indexN(this.fullPointer);
  const document = this.document;
  Object.keys(byN).forEach((k) => {
    const last = byN[k].sort((a, b) => a[1] > b[1] ? -1 : 1)[0];
    const [n, , end] = last;
    if (end < document[n].length) {
      post.push([n, end, document[n].length]);
    }
  });
  const postWords = this.toView(post);
  if (!regs) {
    return postWords;
  }
  return postWords.match(regs, group, opts);
};
var growLeft = function(regs, group, opts) {
  if (typeof regs === "string") {
    regs = this.world.methods.one.parseMatch(regs, opts, this.world);
  }
  regs[regs.length - 1].end = true;
  const ptrs = this.fullPointer;
  this.forEach((m, n) => {
    const more = m.before(regs, group);
    if (more.found) {
      const terms = more.terms();
      ptrs[n][1] -= terms.length;
      ptrs[n][3] = terms.docs[0][0].id;
    }
  });
  return this.update(ptrs);
};
var growRight = function(regs, group, opts) {
  if (typeof regs === "string") {
    regs = this.world.methods.one.parseMatch(regs, opts, this.world);
  }
  regs[0].start = true;
  const ptrs = this.fullPointer;
  this.forEach((m, n) => {
    const more = m.after(regs, group);
    if (more.found) {
      const terms = more.terms();
      ptrs[n][2] += terms.length;
      ptrs[n][4] = null;
    }
  });
  return this.update(ptrs);
};
var grow = function(regs, group, opts) {
  return this.growRight(regs, group, opts).growLeft(regs, group, opts);
};
var lookaround_default = { before, after, growLeft, growRight, grow };

// node_modules/compromise/src/1-one/match/api/split.js
var combine = function(left, right) {
  return [left[0], left[1], right[2]];
};
var getDoc = (reg, view, group) => {
  if (typeof reg === "string" || Array.isArray(reg)) {
    return view.match(reg, group);
  }
  if (!reg) {
    return view.none();
  }
  return reg;
};
var addIds2 = function(ptr, view) {
  const [n, start, end] = ptr;
  if (view.document[n]?.[start]) {
    ptr[3] ||= view.document[n][start].id;
    if (view.document[n][end - 1]) {
      ptr[4] ||= view.document[n][end - 1].id;
    }
  }
  return ptr;
};
var methods7 = {};
methods7.splitOn = function(m, group) {
  const { splitAll } = this.methods.one.pointer;
  const splits = getDoc(m, this, group).fullPointer;
  const all = splitAll(this.fullPointer, splits);
  let res = [];
  all.forEach((o) => {
    res.push(o.passthrough);
    res.push(o.before);
    res.push(o.match);
    res.push(o.after);
  });
  res = res.filter((p) => p);
  res = res.map((p) => addIds2(p, this));
  return this.update(res);
};
methods7.splitBefore = function(m, group) {
  const { splitAll } = this.methods.one.pointer;
  const splits = getDoc(m, this, group).fullPointer;
  const all = splitAll(this.fullPointer, splits);
  for (let i = 0;i < all.length; i += 1) {
    if (!all[i].after && all[i + 1]?.before) {
      if (all[i].match && all[i].match[0] === all[i + 1].before[0]) {
        all[i].after = all[i + 1].before;
        delete all[i + 1].before;
      }
    }
  }
  let res = [];
  all.forEach((o) => {
    res.push(o.passthrough);
    res.push(o.before);
    if (o.match && o.after) {
      res.push(combine(o.match, o.after));
    } else {
      res.push(o.match);
    }
  });
  res = res.filter((p) => p);
  res = res.map((p) => addIds2(p, this));
  return this.update(res);
};
methods7.splitAfter = function(m, group) {
  const { splitAll } = this.methods.one.pointer;
  const splits = getDoc(m, this, group).fullPointer;
  const all = splitAll(this.fullPointer, splits);
  let res = [];
  all.forEach((o) => {
    res.push(o.passthrough);
    if (o.before && o.match) {
      res.push(combine(o.before, o.match));
    } else {
      res.push(o.before);
      res.push(o.match);
    }
    res.push(o.after);
  });
  res = res.filter((p) => p);
  res = res.map((p) => addIds2(p, this));
  return this.update(res);
};
methods7.split = methods7.splitAfter;
var split_default = methods7;

// node_modules/compromise/src/1-one/match/api/join.js
var isNeighbour = function(ptrL, ptrR) {
  if (!ptrL || !ptrR) {
    return false;
  }
  if (ptrL[0] !== ptrR[0]) {
    return false;
  }
  return ptrL[2] === ptrR[1];
};
var mergeIf = function(doc, lMatch, rMatch) {
  const world2 = doc.world;
  const parseMatch = world2.methods.one.parseMatch;
  lMatch ||= ".$";
  rMatch ||= "^.";
  const leftMatch = parseMatch(lMatch, {}, world2);
  const rightMatch = parseMatch(rMatch, {}, world2);
  leftMatch[leftMatch.length - 1].end = true;
  rightMatch[0].start = true;
  const ptrs = doc.fullPointer;
  const res = [ptrs[0]];
  for (let i = 1;i < ptrs.length; i += 1) {
    const ptrL = res[res.length - 1];
    const ptrR = ptrs[i];
    const left = doc.update([ptrL]);
    const right = doc.update([ptrR]);
    if (isNeighbour(ptrL, ptrR) && left.has(leftMatch) && right.has(rightMatch)) {
      res[res.length - 1] = [ptrL[0], ptrL[1], ptrR[2], ptrL[3], ptrR[4]];
    } else {
      res.push(ptrR);
    }
  }
  return doc.update(res);
};
var methods8 = {
  joinIf: function(lMatch, rMatch) {
    return mergeIf(this, lMatch, rMatch);
  },
  join: function() {
    return mergeIf(this);
  }
};
var join_default = methods8;

// node_modules/compromise/src/1-one/match/api/index.js
var methods9 = { ...match_default, ...lookaround_default, ...split_default, ...join_default };
methods9.lookBehind = methods9.before;
methods9.lookBefore = methods9.before;
methods9.lookAhead = methods9.after;
methods9.lookAfter = methods9.after;
methods9.notIf = methods9.ifNo;
var matchAPI = function(View2) {
  Object.assign(View2.prototype, methods9);
};
var api_default4 = matchAPI;

// node_modules/compromise/src/1-one/match/methods/parseMatch/splitGroups.js
var prefix2 = new Set("!~[^");
var suffix = new Set("?]+*$~");
var whitespace = /\s/;
var splitGroups = (str) => {
  if (!str.includes("(") || !str.includes(")"))
    return [str];
  const length2 = str.length;
  const afterSuffix = new Uint32Array(length2 + 1);
  const bodyEnd = new Uint32Array(length2);
  const captureEnd = new Uint32Array(length2);
  afterSuffix[length2] = length2;
  let close = -1;
  let capture = 0;
  for (let i2 = length2 - 1;i2 >= 0; i2--) {
    afterSuffix[i2] = suffix.has(str[i2]) ? afterSuffix[i2 + 1] : i2;
    if (str[i2] === ")")
      close = i2;
    if (str[i2] === "(" && close >= i2 + 3 && str[close - 1] !== "\\") {
      const end = afterSuffix[close + 1];
      if (end === length2 || whitespace.test(str[end]))
        bodyEnd[i2] = end;
    }
    if (str[i2] === "<") {
      captureEnd[i2] = capture;
      capture = 0;
    } else if (str[i2] === ">" && !capture && bodyEnd[i2 + 1]) {
      capture = bodyEnd[i2 + 1];
    }
  }
  const parts = [];
  let previous = 0;
  let i = 0;
  while (i < length2) {
    const start = i;
    while (i < length2 && prefix2.has(str[i]))
      i++;
    const end = str[i] === "<" ? captureEnd[i] : bodyEnd[i];
    if (end) {
      parts.push(str.slice(previous, start), str.slice(start, end));
      i = end < length2 ? end + 1 : end;
      previous = i;
    } else if (i === start) {
      i++;
    }
  }
  parts.push(str.slice(previous));
  return parts;
};
var splitGroups_default = splitGroups;

// node_modules/compromise/src/1-one/match/methods/parseMatch/01-parseBlocks.js
var bySlashes = /(?:^|\s)([![^]*(?:<[^<]*>)?\/.*?[^\\/]\/[?\]+*$~]*)(?:\s|$)/;
var byWord = / /g;
var isBlock = (str) => {
  return /^[![^]*(<[^<]*>)?\(/.test(str) && /\)[?\]+*$~]*$/.test(str);
};
var isReg = (str) => {
  return /^[![^]*(<[^<]*>)?\//.test(str) && /\/[?\]+*$~]*$/.test(str);
};
var cleanUp = function(arr) {
  arr = arr.map((str) => str.trim());
  arr = arr.filter((str) => str);
  return arr;
};
var parseBlocks = function(txt) {
  const arr = txt.split(bySlashes);
  let res = [];
  arr.forEach((str) => {
    if (isReg(str)) {
      res.push(str);
      return;
    }
    res = res.concat(splitGroups_default(str));
  });
  res = cleanUp(res);
  let final = [];
  res.forEach((str) => {
    if (isBlock(str)) {
      final.push(str);
    } else if (isReg(str)) {
      final.push(str);
    } else {
      final = final.concat(str.split(byWord));
    }
  });
  final = cleanUp(final);
  return final;
};
var _01_parseBlocks_default = parseBlocks;

// node_modules/compromise/src/1-one/match/methods/parseMatch/02-parseToken.js
var hasMinMax = /\{([0-9]+)?(, *[0-9]*)?\}/;
var andSign = /&&/;
var captureName = /^<\s*([^\s>]+)\s*>/;
var titleCase = (str) => str.charAt(0).toUpperCase() + str.substring(1);
var end = (str) => str.charAt(str.length - 1);
var start = (str) => str.charAt(0);
var stripStart = (str) => str.substring(1);
var stripEnd = (str) => str.substring(0, str.length - 1);
var stripBoth = function(str) {
  str = stripStart(str);
  str = stripEnd(str);
  return str;
};
var parseToken = function(w, opts) {
  const obj = {};
  for (let i = 0;i < 2; i += 1) {
    if (end(w) === "$") {
      obj.end = true;
      w = stripEnd(w);
    }
    if (start(w) === "^") {
      obj.start = true;
      w = stripStart(w);
    }
    if (end(w) === "?") {
      obj.optional = true;
      w = stripEnd(w);
    }
    if (start(w) === "[" || end(w) === "]") {
      obj.group = null;
      if (start(w) === "[") {
        obj.groupStart = true;
      }
      if (end(w) === "]") {
        obj.groupEnd = true;
      }
      w = w.replace(/^\[/, "");
      w = w.replace(/\]$/, "");
      if (start(w) === "<") {
        const res = captureName.exec(w);
        if (!res) {
          throw new SyntaxError("Invalid named capture: expected [<name> ...]");
        }
        if (res.length >= 2) {
          obj.group = res[1];
          w = w.replace(res[0], "");
        }
      }
    }
    if (end(w) === "+") {
      obj.greedy = true;
      w = stripEnd(w);
    }
    if (w !== "*" && end(w) === "*" && w !== "\\*") {
      obj.greedy = true;
      w = stripEnd(w);
    }
    if (start(w) === "!") {
      obj.negative = true;
      w = stripStart(w);
    }
    if (start(w) === "~" && end(w) === "~" && w.length > 2) {
      w = stripBoth(w);
      obj.fuzzy = true;
      obj.min = opts.fuzzy ?? 0.85;
      if (/\(/.test(w) === false) {
        obj.word = w;
        return obj;
      }
    }
    if (start(w) === "/" && end(w) === "/") {
      w = stripBoth(w);
      if (opts.caseSensitive) {
        obj.use = "text";
      }
      obj.regex = new RegExp(w);
      return obj;
    }
    if (hasMinMax.test(w) === true) {
      w = w.replace(hasMinMax, (_a, b, c) => {
        if (c === undefined) {
          obj.min = Number(b);
          obj.max = Number(b);
        } else {
          c = c.replace(/, */, "");
          if (b === undefined) {
            obj.min = 0;
            obj.max = Number(c);
          } else {
            obj.min = Number(b);
            obj.max = Number(c || 999);
          }
        }
        obj.greedy = true;
        if (!obj.min) {
          obj.optional = true;
        }
        return "";
      });
    }
    if (start(w) === "(" && end(w) === ")") {
      if (andSign.test(w)) {
        obj.choices = w.split(andSign);
        obj.operator = "and";
      } else {
        obj.choices = w.split("|");
        obj.operator = "or";
      }
      obj.choices[0] = stripStart(obj.choices[0]);
      const last = obj.choices.length - 1;
      obj.choices[last] = stripEnd(obj.choices[last]);
      obj.choices = obj.choices.map((s) => s.trim());
      obj.choices = obj.choices.filter((s) => s);
      obj.choices = obj.choices.map((str) => {
        return str.split(/ /g).map((s) => parseToken(s, opts));
      });
      w = "";
    }
    if (start(w) === "{" && end(w) === "}") {
      w = stripBoth(w);
      obj.root = w;
      if (/\//.test(w)) {
        const split = obj.root.split(/\//);
        obj.root = split[0];
        obj.pos = split[1];
        if (obj.pos === "adj") {
          obj.pos = "Adjective";
        }
        obj.pos = obj.pos.charAt(0).toUpperCase() + obj.pos.substr(1).toLowerCase();
        if (split[2] !== undefined) {
          obj.sense = split[2];
        }
      }
      return obj;
    }
    if (start(w) === "<" && end(w) === ">") {
      w = stripBoth(w);
      obj.chunk = titleCase(w);
      obj.greedy = true;
      return obj;
    }
    if (start(w) === "%" && end(w) === "%") {
      w = stripBoth(w);
      obj.switch = w;
      return obj;
    }
  }
  if (start(w) === "#") {
    obj.tag = stripStart(w);
    obj.tag = titleCase(obj.tag);
    return obj;
  }
  if (start(w) === "@") {
    obj.method = stripStart(w);
    return obj;
  }
  if (w === ".") {
    obj.anything = true;
    return obj;
  }
  if (w === "*") {
    obj.anything = true;
    obj.greedy = true;
    obj.optional = true;
    return obj;
  }
  if (w) {
    w = w.replace("\\*", "*");
    w = w.replace("\\.", ".");
    if (opts.caseSensitive) {
      obj.use = "text";
    } else {
      w = w.toLowerCase();
    }
    obj.word = w;
  }
  return obj;
};
var _02_parseToken_default = parseToken;

// node_modules/compromise/src/1-one/match/methods/parseMatch/03-splitHyphens.js
var hasDash = /[a-z0-9][-–—][a-z]/i;
var splitHyphens = function(regs, world2) {
  const prefixes = world2.model.one.prefixes;
  for (let i = regs.length - 1;i >= 0; i -= 1) {
    const reg = regs[i];
    if (reg.word && hasDash.test(reg.word)) {
      let words = reg.word.split(/[-–—]/g);
      if (Object.hasOwn(prefixes, words[0])) {
        continue;
      }
      words = words.filter((w) => w).reverse();
      regs.splice(i, 1);
      words.forEach((w) => {
        const obj = { ...reg };
        obj.word = w;
        regs.splice(i, 0, obj);
      });
    }
  }
  return regs;
};
var _03_splitHyphens_default = splitHyphens;

// node_modules/compromise/src/1-one/match/methods/parseMatch/04-inflect-root.js
var addVerbs = function(token, world2) {
  const { all } = world2.methods.two.transform.verb || {};
  const str = token.root;
  if (!all) {
    return [];
  }
  return all(str, world2.model);
};
var addNoun = function(token, world2) {
  const { all } = world2.methods.two.transform.noun || {};
  if (!all) {
    return [token.root];
  }
  return all(token.root, world2.model);
};
var addAdjective = function(token, world2) {
  const { all } = world2.methods.two.transform.adjective || {};
  if (!all) {
    return [token.root];
  }
  return all(token.root, world2.model);
};
var inflectRoot = function(regs, world2) {
  regs = regs.map((token) => {
    if (token.root) {
      if (world2.methods.two && world2.methods.two.transform) {
        let choices = [];
        if (token.pos) {
          if (token.pos === "Verb") {
            choices = choices.concat(addVerbs(token, world2));
          } else if (token.pos === "Noun") {
            choices = choices.concat(addNoun(token, world2));
          } else if (token.pos === "Adjective") {
            choices = choices.concat(addAdjective(token, world2));
          }
        } else {
          choices = choices.concat(addVerbs(token, world2));
          choices = choices.concat(addNoun(token, world2));
          choices = choices.concat(addAdjective(token, world2));
        }
        choices = choices.filter((str) => str);
        if (choices.length > 0) {
          token.operator = "or";
          token.fastOr = new Set(choices);
        }
      } else {
        token.machine = token.root;
        delete token.id;
        delete token.root;
      }
    }
    return token;
  });
  return regs;
};
var _04_inflect_root_default = inflectRoot;

// node_modules/compromise/src/1-one/match/methods/parseMatch/05-postProcess.js
var nameGroups = function(regs) {
  let index2 = 0;
  let inGroup = null;
  for (let i = 0;i < regs.length; i++) {
    const token = regs[i];
    if (token.groupStart === true) {
      inGroup = token.group;
      if (inGroup === null) {
        inGroup = String(index2);
        index2 += 1;
      }
    }
    if (inGroup !== null) {
      token.group = inGroup;
    }
    if (token.groupEnd === true) {
      inGroup = null;
    }
  }
  return regs;
};
var doFastOrMode = function(tokens) {
  return tokens.map((token) => {
    if (token.choices !== undefined) {
      if (token.operator !== "or") {
        return token;
      }
      if (token.fuzzy === true) {
        return token;
      }
      const shouldPack = token.choices.every((block) => {
        if (block.length !== 1) {
          return false;
        }
        const reg = block[0];
        if (reg.fuzzy === true) {
          return false;
        }
        if (reg.start || reg.end) {
          return false;
        }
        if (reg.word !== undefined && reg.negative !== true && reg.optional !== true && reg.method !== true) {
          return true;
        }
        return false;
      });
      if (shouldPack === true) {
        token.fastOr = new Set;
        token.choices.forEach((block) => {
          token.fastOr.add(block[0].word);
        });
        delete token.choices;
      }
    }
    return token;
  });
};
var fuzzyOr = function(regs) {
  return regs.map((reg) => {
    if (reg.fuzzy && reg.choices) {
      reg.choices.forEach((r) => {
        if (r.length === 1 && r[0].word) {
          r[0].fuzzy = true;
          r[0].min = reg.min;
        }
      });
    }
    return reg;
  });
};
var postProcess = function(regs) {
  regs = nameGroups(regs);
  regs = doFastOrMode(regs);
  regs = fuzzyOr(regs);
  return regs;
};
var _05_postProcess_default = postProcess;

// node_modules/compromise/src/1-one/match/methods/parseMatch/index.js
var syntax = function(input, opts, world2) {
  if (input === null || input === undefined || input === "") {
    return [];
  }
  opts ||= {};
  if (typeof input === "number") {
    input = String(input);
  }
  let tokens = _01_parseBlocks_default(input);
  tokens = tokens.map((str) => _02_parseToken_default(str, opts));
  tokens = _03_splitHyphens_default(tokens, world2);
  tokens = _04_inflect_root_default(tokens, world2);
  tokens = _05_postProcess_default(tokens, opts);
  return tokens;
};
var parseMatch_default = syntax;

// node_modules/compromise/src/1-one/match/methods/match/01-failFast.js
var anyIntersection = function(setA, setB) {
  for (const elem of setB) {
    if (setA.has(elem)) {
      return true;
    }
  }
  return false;
};
var failFast = function(regs, cache) {
  for (let i = 0;i < regs.length; i += 1) {
    const reg = regs[i];
    if (reg.optional === true || reg.negative === true || reg.fuzzy === true) {
      continue;
    }
    if (reg.word !== undefined && cache.has(reg.word) === false) {
      return true;
    }
    if (reg.tag !== undefined && cache.has("#" + reg.tag) === false) {
      return true;
    }
    if (reg.fastOr !== undefined && anyIntersection(reg.fastOr, cache) === false) {
      return true;
    }
  }
  return false;
};
var _01_failFast_default = failFast;

// node_modules/compromise/src/1-one/match/methods/match/term/_fuzzy.js
var editDistance = function(strA, strB) {
  const aLength = strA.length, bLength = strB.length;
  if (aLength === 0) {
    return bLength;
  }
  if (bLength === 0) {
    return aLength;
  }
  const limit = (bLength > aLength ? bLength : aLength) + 1;
  if (Math.abs(aLength - bLength) > (limit || 100)) {
    return limit || 100;
  }
  const matrix = [];
  for (let i = 0;i < limit; i++) {
    matrix[i] = [i];
    matrix[i].length = limit;
  }
  for (let i = 0;i < limit; i++) {
    matrix[0][i] = i;
  }
  let j, a_index, b_index, cost, min, t2;
  for (let i = 1;i <= aLength; ++i) {
    a_index = strA[i - 1];
    for (j = 1;j <= bLength; ++j) {
      if (i === j && matrix[i][j] > 4) {
        return aLength;
      }
      b_index = strB[j - 1];
      cost = a_index === b_index ? 0 : 1;
      min = matrix[i - 1][j] + 1;
      if ((t2 = matrix[i][j - 1] + 1) < min)
        min = t2;
      if ((t2 = matrix[i - 1][j - 1] + cost) < min)
        min = t2;
      const shouldUpdate = i > 1 && j > 1 && a_index === strB[j - 2] && strA[i - 2] === b_index && (t2 = matrix[i - 2][j - 2] + cost) < min;
      if (shouldUpdate) {
        matrix[i][j] = t2;
      } else {
        matrix[i][j] = min;
      }
    }
  }
  return matrix[aLength][bLength];
};
var fuzzyMatch = function(strA, strB, minLength = 3) {
  if (strA === strB) {
    return 1;
  }
  if (strA.length < minLength || strB.length < minLength) {
    return 0;
  }
  const steps = editDistance(strA, strB);
  const length2 = Math.max(strA.length, strB.length);
  const relative = length2 === 0 ? 0 : steps / length2;
  const similarity = 1 - relative;
  return similarity;
};
var _fuzzy_default = fuzzyMatch;

// node_modules/compromise/src/1-one/match/methods/termMethods.js
var startQuote = /([\u0022\uFF02\u0027\u201C\u2018\u201F\u201B\u201E\u2E42\u201A\u00AB\u2039\u2035\u2036\u2037\u301D\u0060\u301F])/;
var endQuote = /([\u0022\uFF02\u0027\u201D\u2019\u00BB\u203A\u2032\u2033\u2034\u301E\u00B4])/;
var hasHyphen = /^[-–—]$/;
var hasDash2 = / [-–—]{1,3} /;
var hasPost = (term, punct) => term.post.indexOf(punct) !== -1;
var methods10 = {
  hasQuote: (term) => startQuote.test(term.pre) || endQuote.test(term.post),
  hasComma: (term) => hasPost(term, ","),
  hasPeriod: (term) => hasPost(term, ".") === true && hasPost(term, "...") === false,
  hasExclamation: (term) => hasPost(term, "!"),
  hasQuestionMark: (term) => hasPost(term, "?") || hasPost(term, "¿"),
  hasEllipses: (term) => hasPost(term, "..") || hasPost(term, "…"),
  hasSemicolon: (term) => hasPost(term, ";"),
  hasColon: (term) => hasPost(term, ":"),
  hasSlash: (term) => /\//.test(term.text),
  hasHyphen: (term) => hasHyphen.test(term.post) || hasHyphen.test(term.pre),
  hasDash: (term) => hasDash2.test(term.post) || hasDash2.test(term.pre),
  hasContraction: (term) => Boolean(term.implicit),
  isAcronym: (term) => term.tags.has("Acronym"),
  isKnown: (term) => term.tags.size > 0,
  isTitleCase: (term) => /^\p{Lu}[a-z'\u00C0-\u00FF]/u.test(term.text),
  isUpperCase: (term) => /^\p{Lu}+$/u.test(term.text)
};
methods10.hasQuotation = methods10.hasQuote;
var termMethods_default = methods10;

// node_modules/compromise/src/1-one/match/methods/match/term/doesMatch.js
var wrapMatch = function() {};
var doesMatch = function(term, reg, index2, length2) {
  if (reg.anything === true) {
    return true;
  }
  if (reg.start === true && index2 !== 0) {
    return false;
  }
  if (reg.end === true && index2 !== length2 - 1) {
    return false;
  }
  if (reg.id !== undefined && reg.id === term.id) {
    return true;
  }
  if (reg.word !== undefined) {
    if (reg.use) {
      return reg.word === term[reg.use];
    }
    if (term.machine !== null && term.machine === reg.word) {
      return true;
    }
    if (reg.fuzzy === true) {
      if (reg.word === term.root) {
        return true;
      }
      const score = _fuzzy_default(reg.word, term.normal);
      if (score >= reg.min) {
        return true;
      }
    }
    if (term.alias && term.alias.some((str) => str === reg.word)) {
      return true;
    }
    return reg.word === term.text || reg.word === term.normal;
  }
  if (reg.tag !== undefined) {
    return term.tags.has(reg.tag) === true;
  }
  if (reg.method !== undefined) {
    if (typeof termMethods_default[reg.method] === "function" && termMethods_default[reg.method](term) === true) {
      return true;
    }
    return false;
  }
  if (reg.pre !== undefined) {
    return term.pre && term.pre.includes(reg.pre);
  }
  if (reg.post !== undefined) {
    return term.post && term.post.includes(reg.post);
  }
  if (reg.regex !== undefined) {
    let str = term.normal;
    if (reg.use) {
      str = term[reg.use];
    }
    if (reg.regex.global || reg.regex.sticky) {
      const lastIndex = reg.regex.lastIndex;
      try {
        reg.regex.lastIndex = 0;
        return reg.regex.test(str);
      } finally {
        reg.regex.lastIndex = lastIndex;
      }
    }
    return reg.regex.test(str);
  }
  if (reg.chunk !== undefined) {
    return term.chunk === reg.chunk;
  }
  if (reg.switch !== undefined) {
    return term.switch === reg.switch;
  }
  if (reg.machine !== undefined) {
    return term.normal === reg.machine || term.machine === reg.machine || term.root === reg.machine;
  }
  if (reg.sense !== undefined) {
    return term.sense === reg.sense;
  }
  if (reg.fastOr !== undefined) {
    if (reg.pos && !term.tags.has(reg.pos)) {
      return null;
    }
    const str = term.root || term.implicit || term.machine || term.normal;
    return reg.fastOr.has(str) || reg.fastOr.has(term.text);
  }
  if (reg.choices !== undefined) {
    if (reg.operator === "and") {
      return reg.choices.every((r) => wrapMatch(term, r, index2, length2));
    }
    return reg.choices.some((r) => wrapMatch(term, r, index2, length2));
  }
  return false;
};
wrapMatch = function(t2, reg, index2, length2) {
  const result = doesMatch(t2, reg, index2, length2);
  if (reg.negative === true) {
    return !result;
  }
  return result;
};
var doesMatch_default = wrapMatch;

// node_modules/compromise/src/1-one/match/methods/match/steps/logic/greedy.js
var getGreedy = function(state, endReg) {
  const reg = { ...state.regs[state.r], start: false, end: false };
  const start2 = state.t;
  for (;state.t < state.terms.length; state.t += 1) {
    const count = state.t - start2 + 1;
    if (endReg && doesMatch_default(state.terms[state.t], endReg, state.start_i + state.t, state.phrase_length)) {
      if (reg.min === undefined || count >= reg.min) {
        return state.t;
      }
    }
    if (reg.max !== undefined && count === reg.max) {
      return state.t;
    }
    if (doesMatch_default(state.terms[state.t], reg, state.start_i + state.t, state.phrase_length) === false) {
      if (reg.min !== undefined && count < reg.min) {
        return null;
      }
      return state.t;
    }
  }
  if (reg.min !== undefined && state.t - start2 + 1 < reg.min) {
    return null;
  }
  return state.t;
};
var greedyTo = function(state, nextReg) {
  let t2 = state.t;
  if (!nextReg) {
    return state.terms.length;
  }
  for (;t2 < state.terms.length; t2 += 1) {
    if (doesMatch_default(state.terms[t2], nextReg, state.start_i + t2, state.phrase_length) === true) {
      return t2;
    }
  }
  return null;
};
var isEndGreedy = function(reg, state) {
  if (reg.end === true && reg.greedy === true) {
    if (state.start_i + state.t < state.phrase_length - 1) {
      const tmpReg = { ...reg, end: false };
      if (doesMatch_default(state.terms[state.t], tmpReg, state.start_i + state.t, state.phrase_length) === true) {
        return true;
      }
    }
  }
  return false;
};

// node_modules/compromise/src/1-one/match/methods/match/_lib.js
var getGroup = function(state, term_index) {
  if (!state.groups) {
    state.groups = {};
  }
  if (state.groups[state.inGroup]) {
    return state.groups[state.inGroup];
  }
  state.groups[state.inGroup] = {
    start: term_index,
    length: 0
  };
  return state.groups[state.inGroup];
};

// node_modules/compromise/src/1-one/match/methods/match/steps/astrix.js
var doAstrix = function(state) {
  const { regs } = state;
  const reg = regs[state.r];
  const skipto = greedyTo(state, regs[state.r + 1]);
  if (skipto === null || skipto === state.offset) {
    return null;
  }
  if (reg.min !== undefined && skipto - state.t < reg.min) {
    return null;
  }
  if (reg.max !== undefined && skipto - state.t > reg.max) {
    state.t = state.t + reg.max;
    return true;
  }
  if (state.hasGroup === true) {
    const g = getGroup(state, state.t);
    g.length += skipto - state.t;
  }
  state.t = skipto;
  return true;
};
var astrix_default = doAstrix;

// node_modules/compromise/src/1-one/match/methods/match/steps/logic/and-or.js
var tryChoice = function(state, regs, skipN) {
  let len = 0;
  for (let w = 0;w < regs.length; w += 1) {
    const cr = regs[w];
    const t2 = state.t + skipN + len;
    if (state.terms[t2] === undefined) {
      return 0;
    }
    if (doesMatch_default(state.terms[t2], cr, state.start_i + t2, state.phrase_length) !== true) {
      return 0;
    }
    len += 1;
    if (cr.greedy === true) {
      const gr = { ...cr, start: false, end: false };
      for (let i = t2 + 1;i < state.terms.length; i += 1) {
        if (doesMatch_default(state.terms[i], gr, state.start_i + i, state.phrase_length) !== true) {
          break;
        }
        len += 1;
      }
    }
  }
  return len;
};
var tryChoices = function(state, skipN) {
  const block = state.regs[state.r];
  for (let c = 0;c < block.choices.length; c += 1) {
    const regs = block.choices[c];
    if (!Array.isArray(regs)) {
      return 0;
    }
    const len = tryChoice(state, regs, skipN);
    if (len > 0) {
      return len;
    }
  }
  return 0;
};
var doOrBlock = function(state) {
  const block = state.regs[state.r];
  let skipN = tryChoices(state, 0);
  if (skipN === 0) {
    return 0;
  }
  if (block.greedy === true) {
    let more = tryChoices(state, skipN);
    while (more > 0) {
      skipN += more;
      more = tryChoices(state, skipN);
    }
  }
  return skipN;
};
var doAndBlock = function(state) {
  let longest = 0;
  const reg = state.regs[state.r];
  const allDidMatch = reg.choices.every((block) => {
    const allWords = block.every((cr, w_index) => {
      const tryTerm = state.t + w_index;
      if (state.terms[tryTerm] === undefined) {
        return false;
      }
      return doesMatch_default(state.terms[tryTerm], cr, state.start_i + tryTerm, state.phrase_length);
    });
    if (allWords === true && block.length > longest) {
      longest = block.length;
    }
    return allWords;
  });
  if (allDidMatch === true) {
    return longest;
  }
  return false;
};

// node_modules/compromise/src/1-one/match/methods/match/steps/or-block.js
var orBlock = function(state) {
  const { regs } = state;
  const reg = regs[state.r];
  const skipNum = doOrBlock(state);
  if (skipNum) {
    if (reg.negative === true) {
      return null;
    }
    if (state.hasGroup === true) {
      const g = getGroup(state, state.t);
      g.length += skipNum;
    }
    if (reg.end === true) {
      const end2 = state.phrase_length;
      if (state.t + state.start_i + skipNum !== end2) {
        return null;
      }
    }
    state.t += skipNum;
    return true;
  }
  if (reg.negative === true) {
    if (!reg.optional) {
      state.t += 1;
    }
    return true;
  }
  if (!reg.optional) {
    return null;
  }
  return true;
};
var or_block_default = orBlock;

// node_modules/compromise/src/1-one/match/methods/match/steps/and-block.js
var andBlock = function(state) {
  const { regs } = state;
  const reg = regs[state.r];
  const skipNum = doAndBlock(state);
  if (skipNum) {
    if (reg.negative === true) {
      return null;
    }
    if (state.hasGroup === true) {
      const g = getGroup(state, state.t);
      g.length += skipNum;
    }
    if (reg.end === true) {
      const end2 = state.phrase_length;
      if (state.t + state.start_i + skipNum !== end2) {
        return null;
      }
    }
    state.t += skipNum;
    return true;
  }
  if (reg.negative === true) {
    if (!reg.optional) {
      state.t += 1;
    }
    return true;
  }
  if (!reg.optional) {
    return null;
  }
  return true;
};
var and_block_default = andBlock;

// node_modules/compromise/src/1-one/match/methods/match/steps/logic/negative-greedy.js
var negGreedy = function(state, reg, nextReg) {
  let skip = 0;
  for (let t2 = state.t;t2 < state.terms.length; t2 += 1) {
    let found = doesMatch_default(state.terms[t2], reg, state.start_i + t2, state.phrase_length);
    if (found) {
      break;
    }
    if (nextReg) {
      found = doesMatch_default(state.terms[t2], nextReg, state.start_i + t2, state.phrase_length);
      if (found) {
        break;
      }
    }
    skip += 1;
    if (reg.max !== undefined && skip === reg.max) {
      break;
    }
  }
  if (skip === 0) {
    return false;
  }
  if (reg.min && reg.min > skip) {
    return false;
  }
  state.t += skip;
  return true;
};
var negative_greedy_default = negGreedy;

// node_modules/compromise/src/1-one/match/methods/match/steps/negative.js
var doNegative = function(state) {
  const { regs } = state;
  const reg = regs[state.r];
  const tmpReg = { ...reg };
  tmpReg.negative = false;
  const found = doesMatch_default(state.terms[state.t], tmpReg, state.start_i + state.t, state.phrase_length);
  if (found) {
    return false;
  }
  if (reg.optional) {
    const nextReg = regs[state.r + 1];
    if (nextReg) {
      const fNext = doesMatch_default(state.terms[state.t], nextReg, state.start_i + state.t, state.phrase_length);
      if (fNext) {
        state.r += 1;
      } else if (nextReg.optional && regs[state.r + 2]) {
        const fNext2 = doesMatch_default(state.terms[state.t], regs[state.r + 2], state.start_i + state.t, state.phrase_length);
        if (fNext2) {
          state.r += 2;
        }
      }
    }
  }
  if (reg.greedy) {
    return negative_greedy_default(state, tmpReg, regs[state.r + 1]);
  }
  state.t += 1;
  return true;
};
var negative_default = doNegative;

// node_modules/compromise/src/1-one/match/methods/match/steps/optional-match.js
var foundOptional = function(state) {
  const { regs } = state;
  const reg = regs[state.r];
  const term = state.terms[state.t];
  const nextRegMatched = doesMatch_default(term, regs[state.r + 1], state.start_i + state.t, state.phrase_length);
  if (reg.negative || nextRegMatched) {
    const nextTerm = state.terms[state.t + 1];
    if (!nextTerm || !doesMatch_default(nextTerm, regs[state.r + 1], state.start_i + state.t + 1, state.phrase_length)) {
      state.r += 1;
    }
  }
};
var optional_match_default = foundOptional;

// node_modules/compromise/src/1-one/match/methods/match/steps/greedy-match.js
var greedyMatch = function(state) {
  const { regs, phrase_length } = state;
  const reg = regs[state.r];
  state.t = getGreedy(state, regs[state.r + 1]);
  if (state.t === null) {
    return null;
  }
  if (reg.end === true && state.start_i + state.t !== phrase_length) {
    return null;
  }
  return true;
};
var greedy_match_default = greedyMatch;

// node_modules/compromise/src/1-one/match/methods/match/steps/contraction-skip.js
var contractionSkip = function(state) {
  const term = state.terms[state.t];
  const reg = state.regs[state.r];
  if (term.implicit && state.terms[state.t + 1]) {
    const nextTerm = state.terms[state.t + 1];
    if (!nextTerm.implicit) {
      return;
    }
    if (reg.word === term.normal) {
      state.t += 1;
    }
    if (reg.method === "hasContraction") {
      state.t += 1;
    }
  }
};
var contraction_skip_default = contractionSkip;

// node_modules/compromise/src/1-one/match/methods/match/steps/simple-match.js
var setGroup = function(state, startAt) {
  const reg = state.regs[state.r];
  const g = getGroup(state, startAt);
  if (state.t - state.offset > 1 && reg.greedy) {
    g.length += state.t - startAt;
  } else {
    g.length++;
  }
};
var simpleMatch = function(state) {
  const { regs } = state;
  const reg = regs[state.r];
  const term = state.terms[state.t];
  const startAt = state.t;
  if (reg.optional && regs[state.r + 1] && reg.negative) {
    return true;
  }
  if (reg.optional && regs[state.r + 1]) {
    optional_match_default(state);
  }
  if (term.implicit && state.terms[state.t + 1]) {
    contraction_skip_default(state);
  }
  state.t += 1;
  if (reg.end === true && state.t !== state.terms.length && reg.greedy !== true) {
    return null;
  }
  if (reg.greedy === true) {
    const alive = greedy_match_default(state);
    if (!alive) {
      return null;
    }
  }
  if (state.hasGroup === true) {
    setGroup(state, startAt);
  }
  return true;
};
var simple_match_default = simpleMatch;

// node_modules/compromise/src/1-one/match/methods/match/02-from-here.js
var tryHere = function(terms, regs, start_i, phrase_length, offset = 0) {
  if (offset >= terms.length || regs.length === 0) {
    return null;
  }
  const origin = start_i - offset;
  const state = {
    t: offset,
    offset,
    terms,
    r: 0,
    regs,
    groups: null,
    start_i: origin,
    phrase_length,
    inGroup: null
  };
  for (;state.r < regs.length; state.r += 1) {
    const reg = regs[state.r];
    state.hasGroup = Boolean(reg.group);
    if (state.hasGroup === true) {
      state.inGroup = reg.group;
    } else {
      state.inGroup = null;
    }
    if (!state.terms[state.t]) {
      const alive = regs.slice(state.r).some((remain) => !remain.optional);
      if (alive === false) {
        break;
      }
      return null;
    }
    if (reg.anything === true && reg.greedy === true) {
      const alive = astrix_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    if (reg.choices !== undefined && reg.operator === "or") {
      const alive = or_block_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    if (reg.choices !== undefined && reg.operator === "and") {
      const alive = and_block_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    if (reg.anything === true) {
      if (reg.negative && reg.anything) {
        return null;
      }
      const alive = simple_match_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    if (isEndGreedy(reg, state) === true) {
      const alive = simple_match_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    if (reg.negative) {
      const alive = negative_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    const hasMatch = doesMatch_default(state.terms[state.t], reg, state.start_i + state.t, state.phrase_length);
    if (hasMatch === true) {
      const alive = simple_match_default(state);
      if (!alive) {
        return null;
      }
      continue;
    }
    if (reg.optional === true) {
      continue;
    }
    return null;
  }
  const pntr = [null, start_i, state.t + origin];
  if (pntr[1] === pntr[2]) {
    return null;
  }
  const groups = {};
  if (state.groups) {
    Object.keys(state.groups).forEach((k) => {
      const o = state.groups[k];
      const start2 = origin + o.start;
      groups[k] = [null, start2, start2 + o.length];
    });
  }
  return { pointer: pntr, groups };
};
var _02_from_here_default = tryHere;

// node_modules/compromise/src/1-one/match/methods/match/03-getGroup.js
var getGroup2 = function(res, group) {
  const ptrs = [];
  const byGroup = {};
  if (res.length === 0) {
    return { ptrs, byGroup };
  }
  if (typeof group === "number") {
    group = String(group);
  }
  if (group) {
    res.forEach((r) => {
      if (r.groups[group]) {
        ptrs.push(r.groups[group]);
      }
    });
  } else {
    res.forEach((r) => {
      ptrs.push(r.pointer);
      Object.keys(r.groups).forEach((k) => {
        byGroup[k] ||= [];
        byGroup[k].push(r.groups[k]);
      });
    });
  }
  return { ptrs, byGroup };
};
var _03_getGroup_default = getGroup2;

// node_modules/compromise/src/1-one/match/methods/match/03-notIf.js
var notIf = function(results, not, docs) {
  results = results.filter((res) => {
    const [n, start2, end2] = res.pointer;
    const terms = docs[n].slice(start2, end2);
    for (let i = 0;i < terms.length; i += 1) {
      const found = _02_from_here_default(terms, not, i, terms.length, i);
      if (found !== null) {
        return false;
      }
    }
    return true;
  });
  return results;
};
var _03_notIf_default = notIf;

// node_modules/compromise/src/1-one/match/methods/match/_fixed.js
var isFixed = (regs) => regs.every((reg) => !reg.optional && !reg.greedy && !reg.negative && !reg.choices && !reg.anything && (reg.word !== undefined || reg.tag !== undefined || reg.switch !== undefined || reg.fastOr !== undefined));
var fromFixed = (terms, regs, start2, length2, offset = 0) => {
  if (offset + regs.length > terms.length) {
    return null;
  }
  for (let r = 0;r < regs.length; r += 1) {
    const term = terms[offset + r];
    if (term.implicit) {
      return _02_from_here_default(terms, regs, start2, length2, offset);
    }
    if (doesMatch_default(term, regs[r], start2 + r, length2) !== true) {
      return null;
    }
  }
  const groups = {};
  for (let r = 0;r < regs.length; r += 1) {
    const name = regs[r].group;
    if (name) {
      if (!groups[name]) {
        groups[name] = [null, start2 + r, start2 + r];
      }
      groups[name][2] += 1;
    }
  }
  return { pointer: [null, start2, start2 + regs.length], groups };
};

// node_modules/compromise/src/1-one/match/methods/match/index.js
var addSentence = function(res, n) {
  res.pointer[0] = n;
  Object.keys(res.groups).forEach((k) => {
    res.groups[k][0] = n;
  });
  return res;
};
var handleStart = function(terms, regs, n, attempt) {
  let res = attempt(terms, regs, 0, terms.length);
  if (res) {
    res = addSentence(res, n);
    return res;
  }
  return null;
};
var runMatch = function(docs, todo, cache) {
  cache ||= [];
  const { regs, group, justOne, checkFirst } = todo;
  let results = [];
  if (!regs || regs.length === 0) {
    return { ptrs: [], byGroup: {} };
  }
  const attempt = todo.fixed ?? isFixed(regs) ? fromFixed : _02_from_here_default;
  let minLength = todo.minLength;
  if (minLength === undefined) {
    minLength = 0;
    for (let i = 0;i < regs.length; i += 1) {
      const reg = regs[i];
      if (reg.optional !== true && reg.negative !== true) {
        minLength += 1;
      }
    }
  }
  docs:
    for (let n = 0;n < docs.length; n += 1) {
      const terms = docs[n];
      if (cache[n] && _01_failFast_default(regs, cache[n])) {
        continue;
      }
      if (regs[0].start === true) {
        const foundStart = handleStart(terms, regs, n, attempt);
        if (foundStart) {
          results.push(foundStart);
        }
        continue;
      }
      for (let i = 0;i < terms.length; i += 1) {
        if (terms.length - i < minLength) {
          break;
        }
        if (checkFirst && !doesMatch_default(terms[i], regs[0], i, terms.length)) {
          continue;
        }
        let res = attempt(terms, regs, i, terms.length, i);
        if (res) {
          res = addSentence(res, n);
          results.push(res);
          if (justOne === true) {
            break docs;
          }
          const end2 = res.pointer[2];
          if (Math.abs(end2 - 1) > i) {
            i = Math.abs(end2 - 1);
          }
        }
      }
    }
  if (regs[regs.length - 1].end === true) {
    results = results.filter((res) => {
      const n = res.pointer[0];
      return docs[n].length === res.pointer[2];
    });
  }
  if (todo.notIf) {
    results = _03_notIf_default(results, todo.notIf, docs);
  }
  results = _03_getGroup_default(results, group);
  results.ptrs.forEach((ptr) => {
    const [n, start2, end2] = ptr;
    ptr[3] = docs[n][start2].id;
    ptr[4] = docs[n][end2 - 1].id;
  });
  return results;
};
var match_default2 = runMatch;

// node_modules/compromise/src/1-one/match/methods/index.js
var methods11 = {
  one: {
    termMethods: termMethods_default,
    parseMatch: parseMatch_default,
    match: match_default2
  }
};
var methods_default4 = methods11;

// node_modules/compromise/src/1-one/match/lib.js
var lib_default2 = {
  parseMatch: function(str, opts) {
    const world2 = this.world();
    const killUnicode = world2.methods.one.killUnicode;
    if (killUnicode) {
      str = killUnicode(str, world2);
    }
    return world2.methods.one.parseMatch(str, opts, world2);
  }
};

// node_modules/compromise/src/1-one/match/plugin.js
var plugin_default7 = {
  api: api_default4,
  methods: methods_default4,
  lib: lib_default2
};

// node_modules/compromise/src/1-one/output/api/html.js
var isClass = /^\../;
var isId = /^#./;
var escapeXml = (str) => {
  str = str.replaceAll("&", "&amp;");
  str = str.replaceAll("<", "&lt;");
  str = str.replaceAll(">", "&gt;");
  str = str.replaceAll('"', "&quot;");
  str = str.replaceAll("'", "&apos;");
  return str;
};
var toTag = function(k) {
  let start2 = "";
  let end2 = "</span>";
  k = escapeXml(k);
  if (isClass.test(k)) {
    start2 = `<span class="${k.replace(/^\./, "")}"`;
  } else if (isId.test(k)) {
    start2 = `<span id="${k.replace(/^#/, "")}"`;
  } else {
    start2 = `<${k}`;
    end2 = `</${k}>`;
  }
  start2 += ">";
  return { start: start2, end: end2 };
};
var getIndex = function(doc, obj) {
  const starts = {};
  const ends = {};
  Object.keys(obj).forEach((k) => {
    let res = obj[k];
    const tag = toTag(k);
    if (typeof res === "string") {
      res = doc.match(res);
    }
    res.docs.forEach((terms) => {
      if (terms.every((t2) => t2.implicit)) {
        return;
      }
      const a = terms[0].id;
      starts[a] ||= [];
      starts[a].push(tag.start);
      const b = terms.at(-1).id;
      ends[b] ||= [];
      ends[b].push(tag.end);
    });
  });
  return { starts, ends };
};
var html = function(obj) {
  const { starts, ends } = getIndex(this, obj);
  let out = "";
  this.docs.forEach((terms) => {
    for (let i = 0;i < terms.length; i += 1) {
      const t2 = terms[i];
      if (Object.hasOwn(starts, t2.id)) {
        out += starts[t2.id].join("");
      }
      out += t2.pre || "";
      out += t2.text || "";
      if (Object.hasOwn(ends, t2.id)) {
        out += ends[t2.id].join("");
      }
      out += t2.post || "";
    }
  });
  return out;
};
var html_default = { html };

// node_modules/compromise/src/1-one/output/api/_text.js
var endPunctuation = /[,:;)\]*.?~!\u0022\uFF02\u201D\u2019\u00BB\u203A\u2032\u2033\u2034\u301E\u00B4—-]/;
var trimEnd = (str) => {
  let end2 = str.length;
  while (end2 > 0 && endPunctuation.test(str[end2 - 1]))
    end2--;
  return str.slice(0, end2);
};
var trimStart = /^[(['"*~\uFF02\u201C\u2018\u201F\u201B\u201E\u2E42\u201A\u00AB\u2039\u2035\u2036\u2037\u301D\u0060\u301F]+/;
var punctToKill = /[,:;)('"\u201D\]]/;
var isHyphen = /^[-–—]$/;
var hasSpace = / /;
var textFromTerms = function(terms, opts, keepSpace = true) {
  let txt = "";
  terms.forEach((t2) => {
    let pre = t2.pre || "";
    let post = t2.post || "";
    if (opts.punctuation === "some") {
      pre = pre.replace(trimStart, "");
      if (isHyphen.test(post)) {
        post = " ";
      }
      post = post.replace(punctToKill, "");
      post = post.replace(/\?!+/, "?");
      post = post.replace(/!+/, "!");
      post = post.replace(/\?+/, "?");
      post = post.replace(/\.{2,}/, "");
      if (t2.tags.has("Abbreviation")) {
        post = post.replace(/\./, "");
      }
    }
    if (opts.whitespace === "some") {
      pre = pre.replace(/\s/, "");
      post = post.replace(/\s+/, " ");
    }
    if (!opts.keepPunct) {
      pre = pre.replace(trimStart, "");
      if (post === "-") {
        post = " ";
      } else {
        post = trimEnd(post);
      }
    }
    let word = t2[opts.form || "text"] || t2.normal || "";
    if (opts.form === "implicit") {
      word = t2.implicit || t2.text;
    }
    if (opts.form === "root" && t2.implicit) {
      word = t2.root || t2.implicit || t2.normal;
    }
    if ((opts.form === "machine" || opts.form === "implicit" || opts.form === "root") && t2.implicit) {
      if (!post || !hasSpace.test(post)) {
        post += " ";
      }
    }
    txt += pre + word + post;
  });
  if (keepSpace === false) {
    txt = txt.trim();
  }
  if (opts.lowerCase === true) {
    txt = txt.toLowerCase();
  }
  return txt;
};
var textFromDoc = function(docs, opts) {
  let text = "";
  if (!docs || !docs[0] || !docs[0][0]) {
    return text;
  }
  for (let i = 0;i < docs.length; i += 1) {
    text += textFromTerms(docs[i], opts, true);
  }
  if (!opts.keepSpace) {
    text = text.trim();
  }
  if (opts.keepEndPunct === false) {
    if (!docs[0][0].tags.has("Emoticon")) {
      text = text.replace(trimStart, "");
    }
    const last = docs.at(-1);
    if (!last.at(-1).tags.has("Emoticon")) {
      text = trimEnd(text);
    }
    if (text.endsWith(`'`) && !text.endsWith(`s'`)) {
      text = text.replace(/'/, "");
    }
  }
  if (opts.cleanWhitespace === true) {
    text = text.trim();
  }
  return text;
};

// node_modules/compromise/src/1-one/output/api/_fmts.js
var fmts = {
  text: {
    form: "text"
  },
  normal: {
    whitespace: "some",
    punctuation: "some",
    case: "some",
    unicode: "some",
    form: "normal"
  },
  machine: {
    keepSpace: false,
    whitespace: "some",
    punctuation: "some",
    case: "none",
    unicode: "some",
    form: "machine"
  },
  root: {
    keepSpace: false,
    whitespace: "some",
    punctuation: "some",
    case: "some",
    unicode: "some",
    form: "root"
  },
  implicit: {
    form: "implicit"
  }
};
fmts.clean = fmts.normal;
fmts.reduced = fmts.root;
var _fmts_default = fmts;

// node_modules/compromise/src/1-one/output/methods/hash.js
var k = [];
var i = 0;
for (;i < 64; i++) {
  k[i] = 0 | Math.sin((i + 1) % Math.PI) * 4294967296;
}
var md5 = function(s) {
  let b, c, d, j = decodeURI(encodeURI(s)) + "", a = j.length;
  const h = [b = 1732584193, c = 4023233417, ~b, ~c], words = [];
  s = --a / 4 + 2 | 15;
  words[--s] = a * 8;
  for (;~a; ) {
    words[a >> 2] |= j.charCodeAt(a) << 8 * a--;
  }
  for (i = j = 0;i < s; i += 16) {
    a = h;
    for (;j < 64; a = [
      d = a[3],
      b + ((d = a[0] + [b & c | ~b & d, d & b | ~d & c, b ^ c ^ d, c ^ (b | ~d)][a = j >> 4] + k[j] + ~~words[i | [j, 5 * j + 1, 3 * j + 5, 7 * j][a] & 15]) << (a = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21][4 * a + j++ % 4]) | d >>> -a),
      b,
      c
    ]) {
      b = a[1] | 0;
      c = a[2];
    }
    for (j = 4;j; )
      h[--j] += a[j];
  }
  for (s = "";j < 32; ) {
    s += (h[j >> 3] >> (1 ^ j++) * 4 & 15).toString(16);
  }
  return s;
};
var hash_default = md5;

// node_modules/compromise/src/1-one/output/api/json.js
var defaults = {
  text: true,
  terms: true
};
var opts = { case: "none", unicode: "some", form: "machine", punctuation: "some" };
var merge = function(a, b) {
  return { ...a, ...b };
};
var fns4 = {
  text: (terms) => textFromTerms(terms, { keepPunct: true }, false),
  normal: (terms) => textFromTerms(terms, merge(_fmts_default.normal, { keepPunct: true }), false),
  implicit: (terms) => textFromTerms(terms, merge(_fmts_default.implicit, { keepPunct: true }), false),
  machine: (terms) => textFromTerms(terms, opts, false),
  root: (terms) => textFromTerms(terms, merge(opts, { form: "root" }), false),
  hash: (terms) => hash_default(textFromTerms(terms, { keepPunct: true }, false)),
  offset: (terms) => {
    const len = fns4.text(terms).length;
    return {
      index: terms[0].offset.index,
      start: terms[0].offset.start,
      length: len
    };
  },
  terms: (terms) => {
    return terms.map((t2) => ({ ...t2, tags: [...t2.tags] }));
  },
  confidence: (_terms, view, i2) => view.eq(i2).confidence(),
  syllables: (_terms, view, i2) => view.eq(i2).syllables(),
  sentence: (_terms, view, i2) => view.eq(i2).fullSentence().text(),
  dirty: (terms) => terms.some((t2) => t2.dirty === true)
};
fns4.sentences = fns4.sentence;
fns4.clean = fns4.normal;
fns4.reduced = fns4.root;
var toJSON = function(view, option) {
  option ||= {};
  if (typeof option === "string") {
    option = {};
  }
  option = { ...defaults, ...option };
  if (option.offset) {
    view.compute("offset");
  }
  return view.docs.map((terms, i2) => {
    const res = {};
    Object.keys(option).forEach((k2) => {
      if (option[k2] && fns4[k2]) {
        res[k2] = fns4[k2](terms, view, i2);
      }
    });
    return res;
  });
};
var methods12 = {
  json: function(n) {
    const res = toJSON(this, n);
    if (typeof n === "number") {
      return res[n];
    }
    return res;
  }
};
methods12.data = methods12.json;
var json_default = methods12;

// node_modules/compromise/src/1-one/output/api/debug.js
var isClientSide = () => typeof window !== "undefined" && window.document;
var debug3 = function(fmt) {
  const debugMethods = this.methods.one.debug || {};
  if (fmt && Object.hasOwn(debugMethods, fmt)) {
    debugMethods[fmt](this);
    return this;
  }
  if (isClientSide()) {
    debugMethods.clientSide(this);
    return this;
  }
  debugMethods.tags(this);
  return this;
};
var debug_default3 = debug3;

// node_modules/compromise/src/1-one/output/api/wrap.js
var toText = function(term) {
  const pre = term.pre || "";
  const post = term.post || "";
  return pre + term.text + post;
};
var findStarts = function(doc, obj) {
  const starts = {};
  Object.keys(obj).forEach((reg) => {
    const m = doc.match(reg);
    m.fullPointer.forEach((a) => {
      starts[a[3]] = { fn: obj[reg], end: a[2] };
    });
  });
  return starts;
};
var wrap = function(doc, obj) {
  const starts = findStarts(doc, obj);
  let text = "";
  doc.docs.forEach((terms, n) => {
    for (let i2 = 0;i2 < terms.length; i2 += 1) {
      const t2 = terms[i2];
      if (Object.hasOwn(starts, t2.id)) {
        const { fn, end: end2 } = starts[t2.id];
        const m = doc.update([[n, i2, end2]]);
        text += terms[i2].pre || "";
        text += fn(m);
        i2 = end2 - 1;
        text += terms[i2].post || "";
      } else {
        text += toText(t2);
      }
    }
  });
  return text;
};
var wrap_default = wrap;

// node_modules/compromise/src/1-one/output/api/_spec.js
var attributeTags = new Set(["Hyphenated", "Prefix", "SlashedTerm"]);
var rootOf = function(tag, tagSet) {
  const entry = tagSet[tag];
  if (!entry || !entry.parents || entry.parents.length === 0) {
    return tag;
  }
  for (let i2 = 0;i2 < entry.parents.length; i2 += 1) {
    const p = entry.parents[i2];
    if (tagSet[p] && (!tagSet[p].parents || tagSet[p].parents.length === 0)) {
      return p;
    }
  }
  return entry.parents.at(-1);
};
var slotForTerm = function(term, tagSet) {
  const tags = Array.from(term.tags || []);
  if (tags.length === 0) {
    return "-";
  }
  const primary = tags.find((t2) => !attributeTags.has(rootOf(t2, tagSet))) || tags[0];
  return rootOf(primary, tagSet);
};
var makeAliases = function(tagSet) {
  const aliases = {};
  for (const tag in tagSet) {
    const entry = tagSet[tag];
    if (entry.alias) {
      aliases[tag] = entry.alias;
    }
  }
  return aliases;
};
var toSpec = function(doc, world2) {
  const tagSet = world2.model.one.tagSet;
  const aliases = makeAliases(tagSet);
  return doc.docs.map((terms) => {
    const text = terms.reduce((str, t2) => str + t2.pre + t2.text + t2.post, "").trim();
    const tags = terms.map((t2) => {
      const tag = slotForTerm(t2, tagSet);
      return aliases[tag] || tag;
    }).join(",");
    return `${text} {${tags}}`;
  }).join(`
`);
};
var _spec_default = toSpec;

// node_modules/compromise/src/1-one/output/api/out.js
var isObject5 = (val) => {
  return Object.prototype.toString.call(val) === "[object Object]";
};
var topk = function(arr) {
  const counts = new Map;
  arr.forEach((word) => {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  });
  const res = Array.from(counts, ([normal, count]) => ({ normal, count }));
  return res.sort((a, b) => b.count - a.count);
};
var out = function(method) {
  if (isObject5(method)) {
    return wrap_default(this, method);
  }
  if (method === "text") {
    return this.text();
  }
  if (method === "normal") {
    return this.text("normal");
  }
  if (method === "root") {
    return this.text("root");
  }
  if (method === "machine" || method === "reduced") {
    return this.text("machine");
  }
  if (method === "hash" || method === "md5") {
    return hash_default(this.text());
  }
  if (method === "spec") {
    return _spec_default(this, this.world);
  }
  if (method === "json") {
    return this.json();
  }
  if (method === "offset" || method === "offsets") {
    this.compute("offset");
    return this.json({ offset: true });
  }
  if (method === "array") {
    const arr = this.docs.map((terms) => {
      return terms.reduce((str, t2) => {
        return str + t2.pre + t2.text + t2.post;
      }, "").trim();
    });
    return arr.filter((str) => str);
  }
  if (method === "freq" || method === "frequency" || method === "topk") {
    return topk(this.json({ normal: true }).map((o) => o.normal));
  }
  if (method === "terms") {
    return this.docs.flatMap((terms) => terms.map((t2) => t2.text).filter(Boolean));
  }
  if (method === "tags") {
    return this.docs.map((terms) => {
      return terms.reduce((h, t2) => {
        h[t2.implicit || t2.normal] = Array.from(t2.tags);
        return h;
      }, {});
    });
  }
  if (method === "best-tag") {
    this.compute("tagRank");
    return this.docs.map((ts) => {
      return ts.map((t2) => t2.tagRank?.[0] ? `#${t2.tagRank[0]}` : "").join(" ");
    }).join(`
`);
  }
  if (method === "debug") {
    return this.debug();
  }
  return this.text();
};
var methods13 = {
  debug: debug_default3,
  out,
  wrap: function(obj) {
    return wrap_default(this, obj);
  }
};
var out_default = methods13;

// node_modules/compromise/src/1-one/output/api/text.js
var isObject6 = (val) => {
  return Object.prototype.toString.call(val) === "[object Object]";
};
var text_default = {
  text: function(fmt) {
    let opts2 = {};
    if (fmt && typeof fmt === "string" && Object.hasOwn(_fmts_default, fmt)) {
      opts2 = { ..._fmts_default[fmt] };
    } else if (fmt && isObject6(fmt)) {
      opts2 = { ...fmt };
    }
    if (opts2.keepSpace === undefined && !this.isFull()) {
      opts2.keepSpace = false;
    }
    if (opts2.keepEndPunct === undefined && this.pointer) {
      const ptr = this.pointer[0];
      if (ptr?.[1]) {
        opts2.keepEndPunct = false;
      } else {
        opts2.keepEndPunct = true;
      }
    }
    if (opts2.keepPunct === undefined) {
      opts2.keepPunct = true;
    }
    if (opts2.keepSpace === undefined) {
      opts2.keepSpace = true;
    }
    return textFromDoc(this.docs, opts2);
  }
};

// node_modules/compromise/src/1-one/output/api/index.js
var methods14 = { ...out_default, ...text_default, ...json_default, ...html_default };
var addAPI3 = function(View2) {
  Object.assign(View2.prototype, methods14);
};
var api_default5 = addAPI3;

// node_modules/compromise/src/1-one/output/methods/debug/client-side.js
var logClientSide = function(view) {
  console.log("%c -=-=- ", "background-color:#6699cc;");
  view.forEach((m) => {
    console.groupCollapsed(m.text());
    const terms = m.docs[0];
    const out2 = terms.map((t2) => {
      let text = t2.text || "-";
      if (t2.implicit) {
        text = "[" + t2.implicit + "]";
      }
      const tags = "[" + Array.from(t2.tags).join(", ") + "]";
      return { text, tags };
    });
    console.table(out2, ["text", "tags"]);
    console.groupEnd();
  });
};
var client_side_default = logClientSide;

// node_modules/compromise/src/1-one/output/methods/debug/_color.js
var reset = "\x1B[0m";
var cli = {
  green: (str) => "\x1B[32m" + str + reset,
  red: (str) => "\x1B[31m" + str + reset,
  blue: (str) => "\x1B[34m" + str + reset,
  magenta: (str) => "\x1B[35m" + str + reset,
  cyan: (str) => "\x1B[36m" + str + reset,
  yellow: (str) => "\x1B[33m" + str + reset,
  black: (str) => "\x1B[30m" + str + reset,
  dim: (str) => "\x1B[2m" + str + reset,
  i: (str) => "\x1B[3m" + str + reset
};
var _color_default = cli;

// node_modules/compromise/src/1-one/output/methods/debug/tags.js
var tagString = function(tags, model3) {
  if (model3.one.tagSet) {
    tags = tags.map((tag) => {
      if (!Object.hasOwn(model3.one.tagSet, tag)) {
        return tag;
      }
      const c = model3.one.tagSet[tag].color || "blue";
      return _color_default[c](tag);
    });
  }
  return tags.join(", ");
};
var showTags = function(view) {
  const { docs, model: model3 } = view;
  if (docs.length === 0) {
    console.log(_color_default.blue(`
     ──────`));
  }
  docs.forEach((terms) => {
    console.log(_color_default.blue(`
  ┌─────────`));
    terms.forEach((t2) => {
      const tags = [...t2.tags || []];
      let text = t2.text || "-";
      if (t2.sense) {
        text = `{${t2.normal}/${t2.sense}}`;
      }
      if (t2.implicit) {
        text = "[" + t2.implicit + "]";
      }
      text = _color_default.yellow(text);
      let word = "'" + text + "'";
      if (t2.reference) {
        const str2 = view.update([t2.reference]).text("normal");
        word += ` - ${_color_default.dim(_color_default.i("[" + str2 + "]"))}`;
      }
      word = word.padEnd(18);
      const str = _color_default.blue("  │ ") + _color_default.i(word) + "  - " + tagString(tags, model3);
      console.log(str);
    });
  });
  console.log(`
`);
};
var tags_default = showTags;

// node_modules/compromise/src/1-one/output/methods/debug/chunks.js
var showChunks = function(view) {
  const { docs } = view;
  console.log("");
  docs.forEach((terms) => {
    const out2 = [];
    terms.forEach((term) => {
      if (term.chunk === "Noun") {
        out2.push(_color_default.blue(term.implicit || term.normal));
      } else if (term.chunk === "Verb") {
        out2.push(_color_default.green(term.implicit || term.normal));
      } else if (term.chunk === "Adjective") {
        out2.push(_color_default.yellow(term.implicit || term.normal));
      } else if (term.chunk === "Pivot") {
        out2.push(_color_default.red(term.implicit || term.normal));
      } else {
        out2.push(term.implicit || term.normal);
      }
    });
    console.log(out2.join(" "), `
`);
  });
  console.log(`
`);
};
var chunks_default = showChunks;

// node_modules/compromise/src/1-one/output/methods/debug/highlight.js
var split = (txt, offset, index2) => {
  const buff = index2 * 9;
  const start2 = offset.start + buff;
  const end2 = start2 + offset.length;
  const pre = txt.substring(0, start2);
  const mid = txt.substring(start2, end2);
  const post = txt.substring(end2, txt.length);
  return [pre, mid, post];
};
var spliceIn = function(txt, offset, index2) {
  const parts = split(txt, offset, index2);
  return `${parts[0]}${_color_default.blue(parts[1])}${parts[2]}`;
};
var showHighlight = function(doc) {
  if (!doc.found) {
    return;
  }
  const bySentence = {};
  doc.fullPointer.forEach((ptr) => {
    bySentence[ptr[0]] ||= [];
    bySentence[ptr[0]].push(ptr);
  });
  Object.keys(bySentence).forEach((k2) => {
    const full = doc.update([[Number(k2)]]);
    let txt = full.text();
    const matches = doc.update(bySentence[k2]);
    const json = matches.json({ offset: true });
    json.forEach((obj, i2) => {
      txt = spliceIn(txt, obj.offset, i2);
    });
    console.log(txt);
  });
  console.log(`
`);
};
var highlight_default = showHighlight;

// node_modules/compromise/src/1-one/output/methods/debug/index.js
var debug4 = {
  tags: tags_default,
  clientSide: client_side_default,
  chunks: chunks_default,
  highlight: highlight_default
};
var debug_default4 = debug4;

// node_modules/compromise/src/1-one/output/fromSpec.js
var lastBrace = /\{(?=[^{]*$)/;
var comment = /\}[ \t]*#.*$/;
var green = (str) => "\x1B[32m" + str + "\x1B[0m";
var red = (str) => "\x1B[31m" + str + "\x1B[0m";
var dim2 = (str) => "\x1B[2m" + str + "\x1B[0m";
var parseLine = function(line = "") {
  let [text, tags] = line.split(lastBrace);
  if (tags === undefined) {
    return { text: text.replace(/\s#.*$/, "").trimEnd(), tags: null };
  }
  tags = tags.replace(comment, "}");
  tags = tags.split(",").map((tag) => tag.trim());
  const lastTag = tags[tags.length - 1];
  tags[tags.length - 1] = lastTag.replace(/\}$/, "");
  tags = tags.map((tag) => tag.split("|").map((t2) => t2.trim()));
  tags = tags.filter((arr) => arr.some((t2) => t2 !== ""));
  return { text, tags };
};
var toMatchString = function(tags, aliases) {
  return tags.map((arr) => {
    arr = arr.map((str) => {
      return "#" + (aliases[str] || str);
    });
    if (arr.length > 1) {
      return `(${arr.join(" && ")})`;
    }
    return arr[0];
  }).join(" ");
};
var fromSpec = function(spec) {
  const cleanText = spec.split(`
`).filter((line) => line.trim() && !/^\s*#/.test(line)).map((line) => {
    return parseLine(line).text;
  }).join(`
`);
  return this(cleanText);
};
var toTagList = function(tags) {
  const list = tags.map((arr) => arr.join("|"));
  return dim2(`{${list.join(",")}}`);
};
var testSpec = function(spec, verbose2 = true, throwError = false) {
  const nlp2 = this;
  const world2 = nlp2.world();
  const aliases = {};
  const tagSet = world2.model.one.tagSet;
  Object.keys(tagSet).forEach((k2) => {
    if (tagSet[k2].alias) {
      aliases[tagSet[k2].alias] = k2;
    }
  });
  const resultLines = spec.split(`
`).filter((line) => line.trim() && !/^\s*#/.test(line)).map((line) => {
    const { text, tags } = parseLine(line);
    if (tags === null) {
      if (verbose2 !== false) {
        console.log(`${green("✓")} ${green(dim2(text))}`);
      }
      return text;
    }
    const doc = nlp2(text);
    const matchStr = toMatchString(tags, aliases);
    const didMatch = doc.has(matchStr);
    if (verbose2 !== false) {
      if (didMatch === true) {
        console.log(`${green("✓")} ${green(dim2(text))} ${toTagList(tags)}`);
      } else {
        const perTerm = matchStr.split(" ");
        let failure = "";
        const wrong = doc.terms().find((term, i2) => !term.has(perTerm[i2]));
        if (wrong.found) {
          failure = `'${wrong.text("normal")}'`;
          const tag = wrong.out("best-tag");
          if (tag) {
            failure += ` = ${tag}`;
          }
        }
        console.log(`${red("✗")} ${text} ${toTagList(tags)} - ${red(failure)}`);
      }
    }
    if (didMatch === false && throwError === true) {
      throw new Error(`❌ ${text} ${toTagList(tags)}`);
    }
    return didMatch ? null : text;
  }).filter(Boolean).join(`
`);
  return nlp2(resultLines);
};

// node_modules/compromise/src/1-one/output/plugin.js
var plugin_default8 = {
  lib: {
    fromSpec,
    testSpec
  },
  api: api_default5,
  methods: {
    one: {
      hash: hash_default,
      debug: debug_default4
    }
  }
};

// node_modules/compromise/src/1-one/pointers/api/lib/_lib.js
var doesOverlap = function(a, b) {
  if (a[0] !== b[0]) {
    return false;
  }
  const [, startA, endA] = a;
  const [, startB, endB] = b;
  if (startA <= startB && endA > startB) {
    return true;
  }
  if (startB <= startA && endB > startA) {
    return true;
  }
  return false;
};
var getExtent = function(ptrs) {
  let min = ptrs[0][1];
  let max = ptrs[0][2];
  ptrs.forEach((ptr) => {
    if (ptr[1] < min) {
      min = ptr[1];
    }
    if (ptr[2] > max) {
      max = ptr[2];
    }
  });
  return [ptrs[0][0], min, max];
};
var indexN = function(ptrs) {
  const byN = {};
  ptrs.forEach((ref) => {
    byN[ref[0]] ||= [];
    byN[ref[0]].push(ref);
  });
  return byN;
};
var uniquePtrs = function(arr) {
  const obj = {};
  for (let i2 = 0;i2 < arr.length; i2 += 1) {
    obj[arr[i2].join(",")] = arr[i2];
  }
  return Object.values(obj);
};

// node_modules/compromise/src/1-one/pointers/api/lib/split.js
var pivotBy = function(full, m) {
  const [n, start2] = full;
  const mStart = m[1];
  const mEnd = m[2];
  const res = {};
  if (start2 < mStart) {
    const end2 = mStart < full[2] ? mStart : full[2];
    res.before = [n, start2, end2];
  }
  res.match = m;
  if (full[2] > mEnd) {
    res.after = [n, mEnd, full[2]];
  }
  return res;
};
var doesMatch2 = function(full, m) {
  return full[1] <= m[1] && m[2] <= full[2];
};
var splitAll = function(full, m) {
  const byN = indexN(m);
  const res = [];
  full.forEach((ptr) => {
    const [n] = ptr;
    let matches = byN[n] || [];
    matches = matches.filter((p) => doesMatch2(ptr, p));
    if (matches.length === 0) {
      res.push({ passthrough: ptr });
      return;
    }
    matches = matches.sort((a, b) => a[1] - b[1]);
    let carry = ptr;
    matches.forEach((p, i2) => {
      const found = pivotBy(carry, p);
      if (!matches[i2 + 1]) {
        res.push(found);
      } else {
        res.push({ before: found.before, match: found.match });
        if (found.after) {
          carry = found.after;
        }
      }
    });
  });
  return res;
};
var split_default2 = splitAll;

// node_modules/compromise/src/1-one/pointers/methods/getDoc.js
var max = 20;
var blindSweep = function(id, doc, n) {
  for (let i2 = 0;i2 < max; i2 += 1) {
    if (doc[n - i2]) {
      const index2 = doc[n - i2].findIndex((term) => term.id === id);
      if (index2 !== -1) {
        return [n - i2, index2];
      }
    }
    if (doc[n + i2]) {
      const index2 = doc[n + i2].findIndex((term) => term.id === id);
      if (index2 !== -1) {
        return [n + i2, index2];
      }
    }
  }
  return null;
};
var repairEnding = function(ptr, document) {
  const [n, start2, , , endId] = ptr;
  const terms = document[n];
  const newEnd = terms.findIndex((t2) => t2.id === endId);
  if (newEnd === -1) {
    ptr[2] = document[n].length;
    ptr[4] = terms.length > 0 ? terms[terms.length - 1].id : null;
  } else {
    ptr[2] = newEnd;
  }
  return document[n].slice(start2, ptr[2] + 1);
};
var getDoc2 = function(ptrs, document) {
  let doc = [];
  ptrs.forEach((ptr, i2) => {
    if (!ptr) {
      return;
    }
    let [n, start2, end2, id, endId] = ptr;
    let terms = document[n] || [];
    if (start2 === undefined) {
      start2 = 0;
    }
    if (end2 === undefined) {
      end2 = terms.length;
    }
    if (id && (!terms[start2] || terms[start2].id !== id)) {
      const wild = blindSweep(id, document, n);
      if (wild !== null) {
        const len = end2 - start2;
        terms = document[wild[0]].slice(wild[1], wild[1] + len);
        const startId = terms[0] ? terms[0].id : null;
        ptrs[i2] = [wild[0], wild[1], wild[1] + len, startId];
      }
    } else {
      terms = terms.slice(start2, end2);
    }
    if (terms.length === 0) {
      return;
    }
    if (start2 === end2) {
      return;
    }
    if (endId && terms[terms.length - 1].id !== endId) {
      terms = repairEnding(ptr, document);
    }
    doc.push(terms);
  });
  doc = doc.filter((a) => a.length > 0);
  return doc;
};
var getDoc_default = getDoc2;

// node_modules/compromise/src/1-one/pointers/methods/index.js
var termList = function(docs) {
  const arr = [];
  for (let i2 = 0;i2 < docs.length; i2 += 1) {
    for (let t2 = 0;t2 < docs[i2].length; t2 += 1) {
      arr.push(docs[i2][t2]);
    }
  }
  return arr;
};
var methods_default5 = {
  one: {
    termList,
    getDoc: getDoc_default,
    pointer: {
      indexN,
      splitAll: split_default2
    }
  }
};

// node_modules/compromise/src/1-one/pointers/api/lib/union.js
var getUnion = function(a, b) {
  const both = a.concat(b);
  const byN = indexN(both);
  let res = [];
  both.forEach((ptr) => {
    const [n] = ptr;
    if (byN[n].length === 1) {
      res.push(ptr);
      return;
    }
    const hmm = byN[n].filter((m) => doesOverlap(ptr, m));
    hmm.push(ptr);
    const range = getExtent(hmm);
    res.push(range);
  });
  res = uniquePtrs(res);
  return res;
};
var union_default = getUnion;

// node_modules/compromise/src/1-one/pointers/api/lib/difference.js
var subtract = function(refs, not) {
  const res = [];
  const found = split_default2(refs, not);
  found.forEach((o) => {
    if (o.passthrough) {
      res.push(o.passthrough);
    }
    if (o.before) {
      res.push(o.before);
    }
    if (o.after) {
      res.push(o.after);
    }
  });
  return res;
};
var difference_default = subtract;

// node_modules/compromise/src/1-one/pointers/api/lib/intersection.js
var intersection = function(a, b) {
  const start2 = a[1] < b[1] ? b[1] : a[1];
  const end2 = a[2] > b[2] ? b[2] : a[2];
  if (start2 < end2) {
    return [a[0], start2, end2];
  }
  return null;
};
var getIntersection = function(a, b) {
  const byN = indexN(b);
  const res = [];
  a.forEach((ptr) => {
    let hmm = byN[ptr[0]] || [];
    hmm = hmm.filter((p) => doesOverlap(ptr, p));
    if (hmm.length === 0) {
      return;
    }
    hmm.forEach((h) => {
      const overlap = intersection(ptr, h);
      if (overlap) {
        res.push(overlap);
      }
    });
  });
  return res;
};
var intersection_default = getIntersection;

// node_modules/compromise/src/1-one/pointers/api/index.js
var getDoc3 = (m, view) => {
  if (typeof m === "string" || Array.isArray(m)) {
    return view.match(m);
  }
  if (!m) {
    return view.none();
  }
  return m;
};
var addIds3 = function(ptrs, docs) {
  return ptrs.map((ptr) => {
    const [n, start2] = ptr;
    if (docs[n] && docs[n][start2]) {
      ptr[3] = docs[n][start2].id;
    }
    return ptr;
  });
};
var methods15 = {};
methods15.union = function(m) {
  m = getDoc3(m, this);
  let ptrs = union_default(this.fullPointer, m.fullPointer);
  ptrs = addIds3(ptrs, this.document);
  return this.toView(ptrs);
};
methods15.and = methods15.union;
methods15.intersection = function(m) {
  m = getDoc3(m, this);
  let ptrs = intersection_default(this.fullPointer, m.fullPointer);
  ptrs = addIds3(ptrs, this.document);
  return this.toView(ptrs);
};
methods15.not = function(m) {
  m = getDoc3(m, this);
  let ptrs = difference_default(this.fullPointer, m.fullPointer);
  ptrs = addIds3(ptrs, this.document);
  return this.toView(ptrs);
};
methods15.difference = methods15.not;
methods15.complement = function() {
  const doc = this.all();
  let ptrs = difference_default(doc.fullPointer, this.fullPointer);
  ptrs = addIds3(ptrs, this.document);
  return this.toView(ptrs);
};
methods15.settle = function() {
  let ptrs = this.fullPointer;
  ptrs.forEach((ptr) => {
    ptrs = union_default(ptrs, [ptr]);
  });
  ptrs = addIds3(ptrs, this.document);
  return this.update(ptrs);
};
var addAPI4 = function(View2) {
  Object.assign(View2.prototype, methods15);
};
var api_default6 = addAPI4;

// node_modules/compromise/src/1-one/pointers/plugin.js
var plugin_default9 = {
  methods: methods_default5,
  api: api_default6
};

// node_modules/compromise/src/1-one/sweep/lib.js
var lib_default3 = {
  buildNet: function(matches) {
    const methods16 = this.methods();
    const net = methods16.one.buildNet(matches, this.world());
    net.isNet = true;
    return net;
  }
};

// node_modules/compromise/src/1-one/sweep/api.js
var api = function(View2) {
  View2.prototype.sweep = function(net, opts2 = {}) {
    const { world: world2, docs } = this;
    const { methods: methods16 } = world2;
    let found = methods16.one.bulkMatch(docs, net, this.methods, opts2);
    if (opts2.tagger !== false) {
      methods16.one.bulkTagger(found, docs, this.world);
    }
    found = found.map((o) => {
      const ptr = o.pointer;
      const term = docs[ptr[0]][ptr[1]];
      const len = ptr[2] - ptr[1];
      if (term.index) {
        o.pointer = [
          term.index[0],
          term.index[1],
          ptr[1] + len
        ];
      }
      return o;
    });
    const ptrs = found.map((o) => o.pointer);
    found = found.map((obj) => {
      obj.view = this.update([obj.pointer]);
      delete obj.regs;
      delete obj.needs;
      delete obj.pointer;
      delete obj._expanded;
      return obj;
    });
    return {
      view: this.update(ptrs),
      found
    };
  };
};
var api_default7 = api;

// node_modules/compromise/src/1-one/sweep/methods/buildNet/_lib.js
var canCheck = (reg) => Boolean(reg && !reg.optional && !reg.negative && !reg.greedy && !reg.choices && !reg.anything && !reg.regex && !reg.method);
var getBoundary = (reg, boundary) => {
  if (!canCheck(reg) || !reg[boundary]) {
    return null;
  }
  return reg;
};

// node_modules/compromise/src/1-one/sweep/methods/buildNet/01-parse.js
var getTokenNeeds = function(reg) {
  if (reg.optional === true || reg.negative === true) {
    return null;
  }
  if (reg.tag) {
    return "#" + reg.tag;
  }
  if (reg.word) {
    return reg.word;
  }
  if (reg.switch) {
    return `%${reg.switch}%`;
  }
  return null;
};
var hasRequiredHook = function(regs, hook) {
  return regs.some((reg) => {
    if (reg.optional || reg.negative) {
      return false;
    }
    if (getTokenNeeds(reg) === hook) {
      return true;
    }
    return reg.operator === "and" && reg.choices && reg.choices.some((side) => hasRequiredHook(side, hook));
  });
};
var getNeeds = function(regs) {
  const needs = [];
  regs.forEach((reg) => {
    needs.push(getTokenNeeds(reg));
    if (reg.operator === "and" && reg.choices) {
      reg.choices.forEach((oneSide) => {
        oneSide.forEach((r) => {
          needs.push(getTokenNeeds(r));
        });
      });
    }
  });
  return needs.filter((str) => str);
};
var getWants = function(regs) {
  const wants = [];
  let count = 0;
  regs.forEach((reg) => {
    if (reg.operator === "or" && !reg.optional && !reg.negative) {
      if (reg.fastOr) {
        Array.from(reg.fastOr).forEach((w) => {
          wants.push(w);
        });
      }
      if (reg.choices) {
        reg.choices.forEach((rs) => {
          rs.forEach((r) => {
            const n = getTokenNeeds(r);
            if (n) {
              wants.push(n);
            }
          });
        });
      }
      count += 1;
    }
  });
  return { wants, count };
};
var parse = function(matches, world2) {
  const parseMatch = world2.methods.one.parseMatch;
  matches.forEach((obj) => {
    obj.regs = parseMatch(obj.match, {}, world2);
    obj.fixed = isFixed(obj.regs);
    obj.checkFirst = canCheck(obj.regs[0]);
    obj.startTerm = getBoundary(obj.regs[0], "start");
    obj.endTerm = getBoundary(obj.regs[obj.regs.length - 1], "end");
    if (typeof obj.ifNo === "string") {
      obj.ifNo = [obj.ifNo];
    }
    if (obj.notIf) {
      obj.notIf = parseMatch(obj.notIf, {}, world2);
    }
    obj.needs = getNeeds(obj.regs);
    if (obj.hook !== undefined) {
      if (typeof obj.hook !== "string" || !obj.needs.includes(obj.hook) || !hasRequiredHook(obj.regs, obj.hook)) {
        throw new Error(`Invalid hook "${obj.hook}" for match "${obj.match}": use a required word, #Tag, or %Switch%.`);
      }
    }
    const { wants, count } = getWants(obj.regs);
    obj.wants = wants;
    obj.minWant = count;
    obj.minWords = obj.regs.filter((o) => !o.optional).length;
    obj.minLength = obj.regs.filter((o) => o.optional !== true && o.negative !== true).length;
  });
  return matches;
};
var _01_parse_default = parse;

// node_modules/compromise/src/1-one/sweep/methods/buildNet/02-index.js
var buildIndex = function(matches, hooks2, hookOrder) {
  const index2 = Object.create(null);
  const seen = new Set;
  const lastRank = Object.keys(hooks2).length;
  matches.forEach((rule, order) => {
    if (seen.has(rule)) {
      return;
    }
    seen.add(rule);
    let anchor = null;
    let rank = lastRank;
    for (let i2 = 0;i2 < rule.needs.length; i2 += 1) {
      const key = rule.needs[i2];
      if (anchor === null || hooks2[key].length < hooks2[anchor].length) {
        anchor = key;
      }
      rank = Math.min(rank, hookOrder[key]);
    }
    if (rule.hook !== undefined) {
      anchor = rule.hook;
    }
    const earlier = [...new Set(rule.wants)].filter((key) => hookOrder[key] < rank).sort((a, b) => hookOrder[a] - hookOrder[b]);
    const keys = anchor === null ? [...new Set(rule.wants)] : [anchor];
    const needs = [...new Set(rule.needs)].filter((key) => key !== anchor);
    const entry = { rule, order, rank, earlier, needs, single: keys.length === 1 };
    for (let i2 = 0;i2 < keys.length; i2 += 1) {
      const key = keys[i2];
      index2[key] ||= [];
      index2[key].push(entry);
    }
  });
  return index2;
};
var _02_index_default = buildIndex;

// node_modules/compromise/src/1-one/sweep/methods/buildNet/index.js
var buildNet = function(matches, world2) {
  matches = _01_parse_default(matches, world2);
  const hooks2 = {};
  matches.forEach((obj) => {
    obj.needs.forEach((str) => {
      hooks2[str] = Array.isArray(hooks2[str]) ? hooks2[str] : [];
      hooks2[str].push(obj);
    });
    obj.wants.forEach((str) => {
      hooks2[str] = Array.isArray(hooks2[str]) ? hooks2[str] : [];
      hooks2[str].push(obj);
    });
  });
  const hookOrder = Object.create(null);
  Object.keys(hooks2).forEach((k2, i2) => {
    hookOrder[k2] = i2;
    const already = new Set;
    hooks2[k2] = hooks2[k2].filter((obj) => {
      if (already.has(obj)) {
        return false;
      }
      already.add(obj);
      return true;
    });
  });
  const always = matches.filter((o) => o.needs.length === 0 && o.wants.length === 0);
  return {
    hooks: hooks2,
    hookOrder,
    index: _02_index_default(matches, hooks2, hookOrder),
    always
  };
};
var buildNet_default = buildNet;

// node_modules/compromise/src/1-one/sweep/methods/sweep/_lib.js
var canMatch = (obj, haves, terms, needs = obj.needs) => {
  const termCount = terms.length;
  if (!(termCount >= obj.minWords)) {
    return false;
  }
  for (let j = 0;j < needs.length; j += 1) {
    if (!haves.has(needs[j])) {
      return false;
    }
  }
  if (obj.ifNo !== undefined) {
    for (let j = 0;j < obj.ifNo.length; j += 1) {
      if (haves.has(obj.ifNo[j])) {
        return false;
      }
    }
  }
  if (obj.wants.length > 0) {
    let count = 0;
    for (let j = 0;j < obj.wants.length; j += 1) {
      if (haves.has(obj.wants[j])) {
        count += 1;
        if (count >= obj.minWant) {
          break;
        }
      }
    }
    if (!(count >= obj.minWant)) {
      return false;
    }
  }
  if (termCount && obj.startTerm && !doesMatch_default(terms[0], obj.startTerm, 0, termCount)) {
    return false;
  }
  if (termCount && obj.endTerm && !doesMatch_default(terms[termCount - 1], obj.endTerm, termCount - 1, termCount)) {
    return false;
  }
  return true;
};
var _lib_default = canMatch;

// node_modules/compromise/src/1-one/sweep/methods/sweep/01-getHooks.js
var getIndexed = function(set, index2, hookOrder, terms) {
  const found = [];
  const seen = new Set;
  set.forEach((key) => {
    const bucket = index2[key];
    if (!Array.isArray(bucket)) {
      return;
    }
    for (let i2 = 0;i2 < bucket.length; i2 += 1) {
      const entry = bucket[i2];
      if (entry.single !== true) {
        if (seen.has(entry)) {
          continue;
        }
        seen.add(entry);
      }
      if (!_lib_default(entry.rule, set, terms, entry.needs)) {
        continue;
      }
      let rank = entry.rank;
      for (let j = 0;j < entry.earlier.length; j += 1) {
        const earlier = entry.earlier[j];
        if (set.has(earlier)) {
          rank = hookOrder[earlier];
          break;
        }
      }
      if (rank === entry.rank) {
        found.push(entry);
      } else {
        found.push({ rule: entry.rule, rank, order: entry.order });
      }
    }
  });
  found.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return found.map((entry) => entry.rule);
};
var getHooks = function(docCaches, net, document) {
  const { hooks: hooks2, index: index2, always } = net;
  let { hookOrder } = net;
  if (!hookOrder) {
    hookOrder = Object.create(null);
    Object.keys(hooks2).forEach((k2, i2) => {
      hookOrder[k2] = i2;
    });
  }
  const lists = docCaches.map((set, n) => {
    if (index2) {
      return getIndexed(set, index2, hookOrder, document[n]);
    }
    const keys = [];
    set.forEach((k2) => {
      if (typeof hookOrder[k2] === "number") {
        keys.push(k2);
      }
    });
    keys.sort((a, b) => hookOrder[a] - hookOrder[b]);
    const maybe = [];
    const already = new Set;
    for (let i2 = 0;i2 < keys.length; i2 += 1) {
      const bucket = hooks2[keys[i2]];
      for (let j = 0;j < bucket.length; j += 1) {
        const m = bucket[j];
        if (!already.has(m)) {
          already.add(m);
          if (_lib_default(m, set, document[n])) {
            maybe.push(m);
          }
        }
      }
    }
    return maybe;
  });
  lists.forEach((list, n) => {
    const termCount = document[n].length;
    for (let i2 = 0;i2 < always.length; i2 += 1) {
      if (termCount >= always[i2].minWords) {
        list.push(always[i2]);
      }
    }
  });
  return lists;
};
var _01_getHooks_default = getHooks;

// node_modules/compromise/src/1-one/sweep/methods/sweep/04-runMatch.js
var runMatch2 = function(maybeList, document, docCache, methods16, opts2) {
  const results = [];
  for (let n = 0;n < maybeList.length; n += 1) {
    const sentence = [document[n]];
    for (let i2 = 0;i2 < maybeList[n].length; i2 += 1) {
      const m = maybeList[n][i2];
      const res = methods16.one.match(sentence, m);
      if (res.ptrs.length > 0) {
        res.ptrs.forEach((ptr) => {
          ptr[0] = n;
          const todo = { ...m, pointer: ptr };
          if (m.unTag !== undefined) {
            todo.unTag = m.unTag;
          }
          results.push(todo);
        });
        if (opts2.matchOne === true) {
          return [results[0]];
        }
      }
    }
  }
  return results;
};
var _04_runMatch_default = runMatch2;

// node_modules/compromise/src/1-one/sweep/methods/sweep/index.js
var sweep = function(document, net, methods16, opts2 = {}) {
  const docCache = methods16.one.cacheDoc(document);
  const maybeList = _01_getHooks_default(docCache, net, document);
  const results = _04_runMatch_default(maybeList, document, docCache, methods16, opts2);
  return results;
};
var sweep_default = sweep;

// node_modules/compromise/src/1-one/tag/methods/_lib.js
var sets = new WeakMap;
var empty = new Set;
var getTagSet = (tags) => {
  if (!tags || tags.length === 0) {
    return empty;
  }
  let set = sets.get(tags);
  if (!set) {
    set = new Set(tags);
    sets.set(tags, set);
  }
  return set;
};
var _lib_default2 = getTagSet;

// node_modules/compromise/src/1-one/sweep/methods/tagger/canBe.js
var canBe = function(terms, tag, model3) {
  const tagSet = model3.one.tagSet;
  if (!Object.hasOwn(tagSet, tag)) {
    return true;
  }
  const conflicts = _lib_default2(tagSet[tag].not);
  if (conflicts.size === 0) {
    return true;
  }
  for (let i2 = 0;i2 < terms.length; i2 += 1) {
    const term = terms[i2];
    for (const existing of term.tags) {
      if (conflicts.has(existing)) {
        return false;
      }
    }
  }
  return true;
};
var canBe_default = canBe;

// node_modules/compromise/src/1-one/sweep/methods/tagger/index.js
var tagger = function(list, document, world2) {
  const { model: model3, methods: methods16 } = world2;
  const { getDoc: getDoc4, setTag, unTag } = methods16.one;
  const looksPlural = methods16.two.looksPlural;
  if (list.length === 0) {
    return list;
  }
  if (debug_default.tags) {
    console.log(`

  \x1B[32m→ ${list.length} post-tagger:\x1B[0m`);
  }
  return list.map((todo) => {
    if (!todo.tag && !todo.chunk && !todo.unTag) {
      return;
    }
    const reason = todo.reason || todo.match;
    const terms = getDoc4([todo.pointer], document)[0];
    let validated;
    if (todo.safe === true) {
      if (canBe_default(terms, todo.tag, model3) === false) {
        return;
      }
      if (terms[terms.length - 1].post === "-") {
        return;
      }
      if (typeof todo.tag === "string" && Object.hasOwn(model3.one.tagSet, todo.tag)) {
        validated = model3.one.tagSet[todo.tag];
      }
    }
    if (todo.tag !== undefined) {
      setTag(terms, todo.tag, world2, todo.safe, `[post] '${reason}'`, validated);
      if (todo.tag === "Noun" && looksPlural) {
        const term = terms[terms.length - 1];
        if (looksPlural(term.text)) {
          setTag([term], "Plural", world2, todo.safe, "quick-plural");
        } else {
          setTag([term], "Singular", world2, todo.safe, "quick-singular");
        }
      }
      if (todo.freeze === true) {
        terms.forEach((term) => term.frozen = true);
      }
    }
    if (todo.unTag !== undefined) {
      unTag(terms, todo.unTag, world2, todo.safe, reason);
    }
    if (todo.chunk) {
      terms.forEach((t2) => t2.chunk = todo.chunk);
    }
  });
};
var tagger_default = tagger;

// node_modules/compromise/src/1-one/sweep/methods/index.js
var methods_default6 = {
  buildNet: buildNet_default,
  bulkMatch: sweep_default,
  bulkTagger: tagger_default
};

// node_modules/compromise/src/1-one/sweep/plugin.js
var plugin_default10 = {
  lib: lib_default3,
  api: api_default7,
  methods: {
    one: methods_default6
  }
};

// node_modules/compromise/src/1-one/tag/methods/setTag.js
var isMulti = / /;
var addChunk = function(term, tag) {
  if (tag === "Noun") {
    term.chunk = tag;
  }
  if (tag === "Verb") {
    term.chunk = tag;
  }
};
var tagTerm = function(term, tag, tagSet, isSafe, validated) {
  if (term.tags.has(tag) === true) {
    return null;
  }
  if (tag === ".") {
    return null;
  }
  if (term.frozen === true) {
    isSafe = true;
  }
  const known = tagSet[tag];
  if (known) {
    if (known !== validated && known.not && known.not.length > 0) {
      const conflicts = _lib_default2(known.not);
      for (const existing of term.tags) {
        if (conflicts.has(existing)) {
          if (isSafe === true) {
            return null;
          }
          term.tags.delete(existing);
        }
      }
    }
    if (known.parents && known.parents.length > 0) {
      for (let o = 0;o < known.parents.length; o += 1) {
        term.tags.add(known.parents[o]);
        addChunk(term, known.parents[o]);
      }
    }
  }
  term.tags.add(tag);
  term.dirty = true;
  addChunk(term, tag);
  return true;
};
var multiTag = function(terms, tagString2, tagSet, isSafe) {
  const tags = tagString2.split(isMulti);
  terms.forEach((term, i2) => {
    let tag = tags[i2];
    if (tag) {
      tag = tag.replace(/^#/, "");
      tagTerm(term, tag, tagSet, isSafe);
    }
  });
};
var log = (terms, tag, reason = "") => {
  const yellow = (str) => "\x1B[33m\x1B[3m" + str + "\x1B[0m";
  const i2 = (str) => "\x1B[3m" + str + "\x1B[0m";
  const word = terms.map((t2) => {
    return t2.text || "[" + t2.implicit + "]";
  }).join(" ");
  if (typeof tag !== "string" && tag.length > 2) {
    tag = tag.slice(0, 2).join(", #") + " +";
  }
  tag = typeof tag !== "string" ? tag.join(", #") : tag;
  console.log(` ${yellow(word).padEnd(24)} \x1B[32m→\x1B[0m #${tag.padEnd(22)}  ${i2(reason)}`);
};
var setTag = function(terms, tag, world2 = {}, isSafe, reason, validated) {
  const tagSet = world2.model.one.tagSet || {};
  if (!tag) {
    return;
  }
  if (debug_default.tags) {
    log(terms, tag, reason);
  }
  if (Array.isArray(tag) === true) {
    tag.forEach((tg) => setTag(terms, tg, world2, isSafe));
    return;
  }
  if (typeof tag !== "string") {
    console.warn(`compromise: Invalid tag '${tag}'`);
    return;
  }
  tag = tag.trim();
  if (isMulti.test(tag)) {
    multiTag(terms, tag, tagSet, isSafe);
    return;
  }
  tag = tag.replace(/^#/, "");
  for (let i2 = 0;i2 < terms.length; i2 += 1) {
    tagTerm(terms[i2], tag, tagSet, isSafe, validated);
  }
};
var setTag_default = setTag;

// node_modules/compromise/src/1-one/tag/methods/unTag.js
var unTag = function(terms, tag, tagSet) {
  tag = tag.trim().replace(/^#/, "");
  const children = _lib_default2(tagSet[tag]?.children);
  for (let i2 = 0;i2 < terms.length; i2 += 1) {
    const term = terms[i2];
    if (term.frozen === true) {
      continue;
    }
    if (tag === "*") {
      term.tags.clear();
      continue;
    }
    if (children.size > 0) {
      for (const existing of term.tags) {
        if (children.has(existing)) {
          term.tags.delete(existing);
        }
      }
    }
    term.tags.delete(tag);
  }
};
var unTag_default = unTag;

// node_modules/compromise/src/1-one/tag/methods/canBe.js
var canBe2 = function(term, tag, tagSet) {
  if (!Object.hasOwn(tagSet, tag)) {
    return true;
  }
  const conflicts = _lib_default2(tagSet[tag].not);
  if (conflicts.size === 0) {
    return true;
  }
  for (const existing of term.tags) {
    if (conflicts.has(existing)) {
      return false;
    }
  }
  return true;
};
var canBe_default2 = canBe2;

// node_modules/grad-school/builds/grad-school.mjs
var t2 = function(t3) {
  return t3.children = t3.children || [], t3._cache = t3._cache || {}, t3.props = t3.props || {}, t3._cache.parents = t3._cache.parents || [], t3._cache.children = t3._cache.children || [], t3;
};
var n = /^[ \t]*(#|\/\/)/;
var e = (t3) => {
  const n2 = new Map, e2 = t3.map((t4) => [t4, false]);
  for (;e2.length > 0; ) {
    const [t4, r] = e2.pop();
    if (r)
      n2.set(t4, 2);
    else {
      if (n2.get(t4) === 1)
        throw new Error("[Grad] - cyclic input");
      if (!n2.has(t4)) {
        n2.set(t4, 1), e2.push([t4, true]);
        for (const n3 of t4.children || [])
          e2.push([n3, false]);
      }
    }
  }
  return n2.keys();
};
var r = (t3) => t3 && typeof t3 == "object" && !Array.isArray(t3);
var s = Array.isArray;
var c = (t3) => t3 instanceof Set;
var o = (t3) => (t3 = t3 || "").trim();
var i2 = (t3, n2, e2 = true) => {
  const r2 = e2 ? [] : null, s2 = [t3];
  for (;s2.length > 0; ) {
    const t4 = s2.pop();
    if (e2 && r2.push(t4), t4.children)
      for (let e3 = t4.children.length - 1;e3 >= 0; e3 -= 1) {
        const r3 = t4.children[e3];
        n2 && n2(t4, r3), s2.push(r3);
      }
  }
  return r2;
};
var h = "\x1B[0m";
var a = function(t3, n2) {
  let e2 = "-> ";
  n2 && (e2 = "\x1B[2m→ " + h);
  let r2 = "";
  return i2(t3).forEach((t4, s2) => {
    let c2 = t4.id || "";
    if (n2 && (c2 = "\x1B[31m" + c2 + h), s2 === 0 && !t4.id)
      return;
    const o2 = t4._cache.parents.length;
    r2 += "    ".repeat(o2) + e2 + c2 + `
`;
  }), r2;
};
var l = function(t3) {
  let n2 = i2(t3);
  n2 = n2.map((t4, n3) => {
    const { children: e3, ...r2 } = t4, s2 = r2._cache.parents;
    return r2.parent = n3 > 0 && s2.length > 0 ? s2[s2.length - 1] : null, r2;
  });
  const e2 = n2[0];
  return e2 && !e2.id && Object.keys(e2.props).length === 0 && n2.shift(), n2;
};
var u = { text: a, txt: a, array: l, flat: l };
var d = function(t3, n2) {
  return n2 === "nested" || n2 === "json" ? t3 : n2 === "debug" ? (console.log(a(t3, true)), null) : u.hasOwnProperty(n2) ? u[n2](t3) : t3;
};
var p = (t3) => {
  i2(t3, (t4, n2) => {
    t4.id && (t4._cache.parents = t4._cache.parents || [], n2._cache.parents = t4._cache.parents.concat([t4.id]));
  }, false);
};
var f = (t3) => c(t3) ? "set" : s(t3) ? "array" : r(t3) ? "object" : "scalar";

class j {
  constructor(n2 = t2({})) {
    Object.defineProperty(this, "json", { enumerable: false, value: n2, writable: true });
  }
  get children() {
    return this.json.children;
  }
  get id() {
    return this.json.id;
  }
  get found() {
    return Boolean(this.json.id || this.json.children.length > 0);
  }
  props(t3 = {}) {
    const n2 = this.json.props || {};
    return typeof t3 == "string" && (t3 = { [t3]: true }), this.json.props = Object.assign(n2, t3), this;
  }
  get(n2) {
    n2 = o(n2);
    const e2 = ((t3, n3) => {
      const e3 = ((t4) => typeof t4 != "string" ? t4 : (t4 = t4.replace(/^\//, "")).split(/\//))(n3 = n3 || "");
      for (let n4 = 0;n4 < e3.length; n4 += 1) {
        const r2 = t3.children.find((t4) => t4.id === e3[n4]);
        if (!r2)
          return null;
        t3 = r2;
      }
      return t3;
    })(this.json, n2) || t2({});
    return new j(e2);
  }
  add(n2, e2 = {}) {
    if (s(n2))
      return n2.forEach((t3) => this.add(o(t3), e2)), this;
    n2 = o(n2);
    const r2 = t2({ id: n2, props: { ...e2 } });
    return this.json.children.push(r2), new j(r2);
  }
  remove(t3) {
    return t3 = o(t3), this.json.children = this.json.children.filter((n2) => n2.id !== t3), this;
  }
  nodes() {
    return i2(this.json).map((t3) => {
      const { children: n2, ...e2 } = t3;
      return e2;
    });
  }
  cache() {
    return ((t3) => {
      const n2 = i2(t3), e2 = new Map;
      n2.forEach((t4) => {
        t4._cache.parents = [], t4._cache.children = [], t4.id && e2.set(t4.id, t4);
      }), p(t3), n2.forEach((t4) => {
        t4._cache.parents.forEach((n3) => {
          e2.has(n3) && e2.get(n3)._cache.children.push(t4.id);
        });
      }), t3._cache.children = [...e2.keys()];
    })(this.json), this;
  }
  list() {
    return i2(this.json);
  }
  fillDown() {
    return t3 = this.json, i2(t3, (t4, n2) => {
      n2.props = ((t5, n3) => (Object.keys(n3).forEach((e2) => {
        if (t5[e2] === undefined || f(t5[e2]) === f(n3[e2])) {
          if (c(n3[e2])) {
            const r2 = t5[e2] || new Set;
            return void (t5[e2] = new Set([...r2, ...n3[e2]]));
          }
          if (r(n3[e2])) {
            const r2 = t5[e2] || {};
            return void (t5[e2] = Object.assign({}, n3[e2], r2));
          }
          s(n3[e2]) ? t5[e2] = n3[e2].concat(t5[e2] || []) : t5[e2] === undefined && (t5[e2] = n3[e2]);
        }
      }), t5))(n2.props, t4.props);
    }, false), this;
    var t3;
  }
  depth() {
    let t3 = this.id ? 1 : 0;
    const n2 = new Map([[this.json, t3]]);
    return i2(this.json, (e2, r2) => {
      const s2 = n2.get(e2) + 1;
      n2.set(r2, s2), t3 = Math.max(t3, s2);
    }, false), t3;
  }
  out(t3) {
    return p(this.json), d(this.json, t3);
  }
  debug() {
    return p(this.json), d(this.json, "debug"), this;
  }
}
var g = function(r2) {
  const c2 = function(r3 = []) {
    return typeof r3 == "string" ? function(e2) {
      const r4 = e2.split(/\r?\n/), s2 = [];
      r4.forEach((e3) => {
        if (!e3.trim() || n.test(e3))
          return;
        const r5 = ((t3) => {
          const n2 = /^( {2}|\t)/;
          let e4 = 0;
          for (;n2.test(t3); )
            t3 = t3.replace(n2, ""), e4 += 1;
          return e4;
        })(e3), c4 = function(n2) {
          const e4 = n2.trim().split(/->/);
          let r6 = [];
          e4.forEach((n3) => {
            r6 = r6.concat(function(n4) {
              if (!(n4 = n4.trim()))
                return null;
              if (/^\[/.test(n4) && /\]$/.test(n4)) {
                let e5 = (n4 = (n4 = n4.replace(/^\[/, "")).replace(/\]$/, "")).split(/,/);
                return e5 = e5.map((t3) => t3.trim()).filter(Boolean), e5 = e5.map((n5) => t2({ id: n5 })), e5;
              }
              return [t2({ id: n4 })];
            }(n3));
          }), r6 = r6.filter(Boolean);
          let s3 = r6[0];
          for (let t3 = 1;t3 < r6.length; t3 += 1)
            s3.children.push(r6[t3]), s3 = r6[t3];
          return r6[0];
        }(e3);
        c4 && s2.push({ indent: r5, node: c4 });
      });
      const c3 = s2.reduce((t3, n2) => Math.min(t3, n2.indent), 1 / 0);
      s2.forEach((t3) => {
        t3.indent -= c3;
      });
      let o2 = function(t3) {
        const n2 = { children: [] };
        return t3.forEach((e3, r5) => {
          if (e3.indent === 0)
            n2.children = n2.children.concat(e3.node);
          else if (t3[r5 - 1]) {
            const n3 = function(t4, n4) {
              const e4 = t4[n4].indent;
              for (;n4 >= 0; n4 -= 1)
                if (t4[n4].indent < e4)
                  return t4[n4];
              return t4[0];
            }(t3, r5);
            n3.node.children.push(e3.node);
          }
        }), n2;
      }(s2);
      return o2 = t2(o2), o2;
    }(r3) : s(r3) ? function(n2) {
      const r4 = new Map;
      (n2 = n2.map((n3) => t2({ ...n3, children: [] }))).forEach((t3) => {
        r4.set(t3.id, t3);
      });
      const s2 = t2({});
      return n2.forEach((t3) => {
        if (t3.parent)
          if (r4.has(t3.parent)) {
            const n3 = r4.get(t3.parent);
            delete t3.parent, n3.children.push(t3);
          } else
            console.warn(`[Grad] - missing node '${t3.parent}'`);
        else
          s2.children.push(t3);
      }), e(n2), s2;
    }(r3) : ((n2) => {
      for (const r4 of e([n2]))
        t2(r4);
      return n2;
    })(r3);
  }(r2);
  return new j(c2);
};

// node_modules/compromise/src/1-one/tag/methods/addTags/_colors.js
var colors = {
  Noun: "blue",
  Verb: "green",
  Negative: "green",
  Date: "red",
  Value: "red",
  Adjective: "magenta",
  Connector: "cyan",
  Determiner: "cyan",
  Hyphenated: "cyan",
  Adverb: "cyan"
};
var _colors_default = colors;

// node_modules/compromise/src/1-one/tag/methods/addTags/02-fmt.js
var getColor = function(node) {
  if (Object.hasOwn(_colors_default, node.id)) {
    return _colors_default[node.id];
  }
  if (Object.hasOwn(_colors_default, node.is)) {
    return _colors_default[node.is];
  }
  const found = node._cache.parents.find((c2) => _colors_default[c2]);
  return _colors_default[found];
};
var fmt = function(nodes) {
  const res = {};
  nodes.forEach((node) => {
    const { not, also, is, novel } = node.props;
    let parents = node._cache.parents;
    if (also) {
      parents = parents.concat(also);
    }
    res[node.id] = {
      is,
      not,
      novel,
      also,
      parents,
      children: [],
      color: getColor(node),
      alias: node.alias
    };
  });
  const resolved = new Set;
  const resolving = new Set;
  const resolveParents = function(tag) {
    if (resolved.has(tag)) {
      return res[tag].parents;
    }
    if (resolving.has(tag)) {
      throw new Error(`compromise: cyclic tag inheritance at '${tag}'`);
    }
    resolving.add(tag);
    const parents = new Set;
    res[tag].parents.forEach((parent) => {
      if (res[parent]) {
        resolveParents(parent).forEach((ancestor) => parents.add(ancestor));
      }
      parents.add(parent);
    });
    res[tag].parents = Array.from(parents);
    resolving.delete(tag);
    resolved.add(tag);
    return res[tag].parents;
  };
  Object.keys(res).forEach((tag) => resolveParents(tag));
  Object.keys(res).forEach((tag) => {
    res[tag].parents.forEach((parent) => {
      if (res[parent]) {
        res[parent].children.push(tag);
      }
    });
  });
  const exclusions = {};
  Object.keys(res).forEach((tag) => {
    exclusions[tag] = res[tag].not;
  });
  Object.keys(res).forEach((k2) => {
    const nots = new Set(exclusions[k2]);
    res[k2].parents.forEach((parent) => {
      for (const not of exclusions[parent] || []) {
        nots.add(not);
      }
    });
    Array.from(nots).forEach((not) => {
      if (res[not]) {
        res[not].children.forEach((tag) => nots.add(tag));
      }
    });
    res[k2].not = Array.from(nots);
    _lib_default2(res[k2].not);
    _lib_default2(res[k2].children);
    const conflicts = [k2, ...res[k2].parents].filter((tag) => nots.has(tag));
    if (conflicts.length > 0) {
      const names = conflicts.map((tag) => `#${tag}`).join(", ");
      console.warn(`compromise: contradictory tag '#${k2}' requires and excludes: ${names}`);
    }
  });
  return res;
};
var _02_fmt_default = fmt;

// node_modules/compromise/src/1-one/tag/methods/addTags/01-validate.js
var toArr = function(input) {
  if (!input) {
    return [];
  }
  if (typeof input === "string") {
    return [input];
  }
  return input.slice();
};
var addImplied = function(tags) {
  Object.keys(tags).forEach((k2) => {
    if (tags[k2].isA) {
      tags[k2].is = tags[k2].isA;
    }
    if (tags[k2].notA) {
      tags[k2].not = tags[k2].notA;
    }
    if (tags[k2].is && typeof tags[k2].is === "string") {
      if (!Object.hasOwn(tags, tags[k2].is)) {
        tags[tags[k2].is] = {};
      }
    }
    toArr(tags[k2].also).forEach((parent) => {
      if (!Object.hasOwn(tags, parent)) {
        tags[parent] = {};
      }
    });
    toArr(tags[k2].not).forEach((excluded) => {
      if (!Object.hasOwn(tags, excluded)) {
        tags[excluded] = {};
      }
    });
  });
  return tags;
};
var validate = function(tags, already) {
  tags = Object.fromEntries(Object.entries({ ...already, ...tags }).map(([tag, definition]) => [tag, { ...definition }]));
  tags = addImplied(tags);
  Object.keys(tags).forEach((k2) => {
    tags[k2].children = toArr(tags[k2].children);
    tags[k2].not = toArr(tags[k2].not);
    if (tags[k2].also) {
      tags[k2].also = toArr(tags[k2].also);
    }
  });
  Object.keys(tags).forEach((k2) => {
    const nots = tags[k2].not || [];
    nots.forEach((no) => {
      if (tags[no] && tags[no].not && !tags[no].not.includes(k2)) {
        tags[no].not.push(k2);
      }
    });
  });
  return tags;
};
var _01_validate_default = validate;

// node_modules/compromise/src/1-one/tag/methods/addTags/index.js
var compute3 = function(allTags) {
  const flatList = Object.keys(allTags).map((k2) => {
    const o2 = allTags[k2];
    const props = { not: new Set(o2.not), also: o2.also, is: o2.is, novel: o2.novel };
    return { id: k2, parent: o2.is, props, children: [], alias: o2.alias };
  });
  const graph = g(flatList).cache().fillDown();
  return graph.out("array");
};
var fromUser = function(tags) {
  Object.keys(tags).forEach((k2) => {
    tags[k2] = { ...tags[k2] };
    tags[k2].novel = true;
  });
  return tags;
};
var addTags = function(tags, already) {
  tags = Object.fromEntries(Object.entries(tags).map(([tag, definition]) => [tag, { ...definition }]));
  if (Object.keys(already).length > 0) {
    tags = fromUser(tags);
  }
  tags = _01_validate_default(tags, already);
  const nodes = compute3(tags);
  const res = _02_fmt_default(nodes);
  return res;
};
var addTags_default = addTags;

// node_modules/compromise/src/1-one/tag/methods/index.js
var methods_default7 = {
  one: {
    setTag: setTag_default,
    unTag: unTag_default,
    addTags: addTags_default,
    canBe: canBe_default2
  }
};

// node_modules/compromise/src/1-one/tag/api/tag.js
var fns5 = {
  tag: function(input, reason = "", isSafe) {
    if (!this.found || !input) {
      return this;
    }
    const terms = this.termList();
    if (terms.length === 0) {
      return this;
    }
    const { methods: methods16, verbose: verbose2, world: world2 } = this;
    if (verbose2 === true) {
      console.log(" +  ", input, reason || "");
    }
    if (Array.isArray(input)) {
      input.forEach((tag) => methods16.one.setTag(terms, tag, world2, isSafe, reason));
    } else {
      methods16.one.setTag(terms, input, world2, isSafe, reason);
    }
    this.uncache();
    return this;
  },
  tagSafe: function(input, reason = "") {
    return this.tag(input, reason, true);
  },
  unTag: function(input, reason) {
    if (!this.found || !input) {
      return this;
    }
    const terms = this.termList();
    if (terms.length === 0) {
      return this;
    }
    const { methods: methods16, verbose: verbose2, model: model3 } = this;
    if (verbose2 === true) {
      console.log(" -  ", input, reason || "");
    }
    const tagSet = model3.one.tagSet;
    if (Array.isArray(input)) {
      input.forEach((tag) => methods16.one.unTag(terms, tag, tagSet));
    } else {
      methods16.one.unTag(terms, input, tagSet);
    }
    this.uncache();
    return this;
  },
  canBe: function(tag) {
    tag = tag.replace(/^#/, "");
    const tagSet = this.model.one.tagSet;
    const canBe3 = this.methods.one.canBe;
    const nope = [];
    this.document.forEach((terms, n2) => {
      terms.forEach((term, i3) => {
        if (!canBe3(term, tag, tagSet)) {
          nope.push([n2, i3, i3 + 1]);
        }
      });
    });
    const noDoc = this.update(nope);
    return this.difference(noDoc);
  }
};
var tag_default = fns5;

// node_modules/compromise/src/1-one/tag/api/index.js
var tagAPI = function(View2) {
  Object.assign(View2.prototype, tag_default);
};
var api_default8 = tagAPI;

// node_modules/compromise/src/1-one/tag/lib.js
var addTags2 = function(tags) {
  const { model: model3, methods: methods16 } = this.world();
  const tagSet = model3.one.tagSet;
  const fn = methods16.one.addTags;
  const res = fn(tags, tagSet);
  model3.one.tagSet = res;
  return this;
};
var lib_default4 = { addTags: addTags2 };

// node_modules/compromise/src/1-one/tag/compute/tagRank.js
var boringTags = new Set(["Auxiliary", "Possessive"]);
var sortByKids = function(tags, tagSet) {
  tags = tags.sort((a2, b) => {
    if (boringTags.has(a2) || !Object.hasOwn(tagSet, b)) {
      return 1;
    }
    if (boringTags.has(b) || !Object.hasOwn(tagSet, a2)) {
      return -1;
    }
    let kids = tagSet[a2].children || [];
    const aKids = kids.length;
    kids = tagSet[b].children || [];
    const bKids = kids.length;
    return aKids - bKids;
  });
  return tags;
};
var tagRank = function(view) {
  const { document, world: world2 } = view;
  const tagSet = world2.model.one.tagSet;
  document.forEach((terms) => {
    terms.forEach((term) => {
      const tags = Array.from(term.tags);
      term.tagRank = sortByKids(tags, tagSet);
    });
  });
};
var tagRank_default = tagRank;

// node_modules/compromise/src/1-one/tag/plugin.js
var plugin_default11 = {
  model: {
    one: { tagSet: {} }
  },
  compute: {
    tagRank: tagRank_default
  },
  methods: methods_default7,
  api: api_default8,
  lib: lib_default4
};

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/01-simple-split.js
var stops = new Set(".!?‽⸘‼⁇⁈⁉।॥؟۔։።፧။។。");
var cjkStops = new Set("。！？｡");
var openers = new Set("「『（【〔《〈“");
var closers = new Set("」』）】〕》〉”");
var whitespace2 = /\s/;
var splitsOnly = /^[.!?‽⸘‼\u2047-\u2049।॥؟۔։።፧။។。]+\s$/;
var splitsOnlyCjk = /^(?:[.!?‽⸘‼\u2047-\u2049।॥؟۔։።፧။។。！？｡]+\s|[。！？｡]+[」』）】〕》〉”]*)$/;
var newLine = /((?:\r?\n|\r)+)/;
var basicSplit = function(text) {
  const all = [];
  const isCjk = /[。！？｡]/.test(text);
  const activeStops = isCjk ? new Set([...stops, ...cjkStops]) : stops;
  for (const line of text.split(newLine)) {
    let start2 = 0;
    const arr = [];
    const emit = (from, end2) => {
      arr.push(line.slice(start2, from), line.slice(from, end2));
      start2 = end2;
    };
    let i3 = 0;
    while (i3 < line.length) {
      if (!activeStops.has(line[i3])) {
        i3++;
        continue;
      }
      const runStart = i3;
      while (i3 < line.length && activeStops.has(line[i3]))
        i3++;
      if (i3 < line.length && whitespace2.test(line[i3])) {
        emit(runStart, i3 + 1);
        i3++;
        continue;
      }
      if (!isCjk)
        continue;
      let j2 = runStart;
      while (j2 < i3) {
        if (!cjkStops.has(line[j2])) {
          j2++;
          continue;
        }
        const from = j2;
        while (j2 < i3 && cjkStops.has(line[j2]))
          j2++;
        let end2 = j2;
        while (end2 < line.length && closers.has(line[end2]))
          end2++;
        if (end2 === j2 || end2 === line.length || whitespace2.test(line[end2]) || openers.has(line[end2])) {
          emit(from, end2);
          if (end2 > i3)
            i3 = end2;
        }
      }
    }
    arr.push(line.slice(start2));
    for (let k2 = 0;k2 < arr.length; k2++) {
      const next = arr[k2 + 1];
      if (next && (isCjk ? splitsOnlyCjk : splitsOnly).test(next)) {
        arr[k2] += next;
        arr[k2 + 1] = "";
      }
      if (arr[k2])
        all.push(arr[k2]);
    }
  }
  return all;
};
var _01_simple_split_default = basicSplit;

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/02-simple-merge.js
var hasLetter = /[\p{L}\p{N}\p{So}]/u;
var hasSomething = /\S/;
var notEmpty = function(splits) {
  const chunks = [];
  for (let i3 = 0;i3 < splits.length; i3++) {
    const s2 = splits[i3];
    if (s2 === undefined || s2 === "") {
      continue;
    }
    if (hasSomething.test(s2) === false || hasLetter.test(s2) === false) {
      if (chunks[chunks.length - 1]) {
        chunks[chunks.length - 1] += s2;
        continue;
      } else if (splits[i3 + 1]) {
        splits[i3 + 1] = s2 + splits[i3 + 1];
        continue;
      }
    }
    chunks.push(s2);
  }
  return chunks;
};
var _02_simple_merge_default = notEmpty;

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/03-smart-merge.js
var hasNewline = function(c2) {
  return Boolean(/\n$/.test(c2));
};
var smartMerge = function(chunks, world2) {
  const isSentence = world2.methods.one.tokenize.isSentence;
  const abbrevs = world2.model.one.abbreviations || new Set;
  const sentences = [];
  for (let i3 = 0;i3 < chunks.length; i3++) {
    const c2 = chunks[i3];
    if (chunks[i3 + 1] && !isSentence(c2, abbrevs) && !hasNewline(c2)) {
      chunks[i3 + 1] = c2 + (chunks[i3 + 1] || "");
    } else if (c2 && c2.length > 0) {
      sentences.push(c2);
      chunks[i3] = "";
    }
  }
  return sentences;
};
var _03_smart_merge_default = smartMerge;

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/04-quote-merge.js
var MAX_QUOTE = 280;
var pairs = {
  '"': '"',
  "＂": "＂",
  "“": "”",
  "‟": "”",
  "„": "”",
  "⹂": "”",
  "‚": "’",
  "«": "»",
  "‹": "›",
  "‵": "′",
  "‶": "″",
  "‷": "‴",
  "〝": "〞",
  "〟": "〞",
  "「": "」",
  "『": "』"
};
var openQuote = RegExp("[" + Object.keys(pairs).join("") + "]", "g");
var closeQuote = RegExp("[" + Object.values(pairs).join("") + "]", "g");
var closesQuote = function(str) {
  if (!str) {
    return false;
  }
  const m = str.match(closeQuote);
  if (m !== null && m.length === 1) {
    return true;
  }
  return false;
};
var quoteMerge = function(splits) {
  const arr = [];
  for (let i3 = 0;i3 < splits.length; i3 += 1) {
    const split2 = splits[i3];
    const m = split2.match(openQuote);
    if (m !== null && m.length === 1) {
      const closed = split2.match(closeQuote);
      if (closed !== null && closed[0] !== m[0]) {
        arr.push(split2);
        continue;
      }
      if (closesQuote(splits[i3 + 1]) && splits[i3 + 1].length < MAX_QUOTE) {
        splits[i3] += splits[i3 + 1];
        arr.push(splits[i3]);
        splits[i3 + 1] = "";
        i3 += 1;
        continue;
      }
      if (closesQuote(splits[i3 + 2])) {
        const toAdd = splits[i3 + 1] + splits[i3 + 2];
        if (toAdd.length < MAX_QUOTE) {
          splits[i3] += toAdd;
          arr.push(splits[i3]);
          splits[i3 + 1] = "";
          splits[i3 + 2] = "";
          i3 += 2;
          continue;
        }
      }
    }
    arr.push(splits[i3]);
  }
  return arr;
};
var _04_quote_merge_default = quoteMerge;

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/05-parens-merge.js
var MAX_LEN = 250;
var hasOpen = /[(\uFF08]/g;
var hasClosed = /[)\uFF09]/g;
var mergeParens = function(splits) {
  const arr = [];
  for (let i3 = 0;i3 < splits.length; i3 += 1) {
    const split2 = splits[i3];
    const m = split2.match(hasOpen);
    if (m !== null && m.length === 1) {
      if (splits[i3 + 1] && splits[i3 + 1].length < MAX_LEN) {
        const m2 = splits[i3 + 1].match(hasClosed);
        if (m2 !== null && m.length === 1 && !hasOpen.test(splits[i3 + 1])) {
          splits[i3] += splits[i3 + 1];
          arr.push(splits[i3]);
          splits[i3 + 1] = "";
          i3 += 1;
          continue;
        }
      }
    }
    arr.push(splits[i3]);
  }
  return arr;
};
var _05_parens_merge_default = mergeParens;

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/index.js
var hasSomething2 = /\S/;
var startWhitespace = /^\s+/;
var splitSentences = function(text, world2) {
  text ||= "";
  text = String(text);
  if (!text || typeof text !== "string" || hasSomething2.test(text) === false) {
    return [];
  }
  const splits = _01_simple_split_default(text);
  let sentences = _02_simple_merge_default(splits);
  sentences = _03_smart_merge_default(sentences, world2);
  sentences = _04_quote_merge_default(sentences);
  sentences = _05_parens_merge_default(sentences);
  if (sentences.length === 0) {
    return [text];
  }
  for (let i3 = 1;i3 < sentences.length; i3 += 1) {
    const ws = sentences[i3].match(startWhitespace);
    if (ws !== null) {
      sentences[i3 - 1] += ws[0];
      sentences[i3] = sentences[i3].replace(startWhitespace, "");
    }
  }
  return sentences;
};
var _01_sentences_default = splitSentences;

// node_modules/compromise/src/1-one/tokenize/methods/web.js
var email = /^[\w.!#$%&'*+/=?^`{|}~-]+@(?:[\w-]+\.)+[a-z]{2,}$/i;
var explicitUrl = /^(?:https?:(?:\/\/)?|www\.)(?:[a-z0-9-]+\.)+[a-z]{2,}(?::[0-9]+)?(?:[/?#]\S*)?$/i;
var bareUrl = /^(?:[a-z0-9-]+\.)+(?:com|net|gov|org|ly|edu|info|biz|dev|ru|jp|de|in|uk|br|io|ai)(?::[0-9]+)?(?:[/?#]\S*)?$/i;
var isWebToken = function(str) {
  if (!str.includes(".")) {
    return false;
  }
  let start2 = 0;
  let end2 = str.length;
  while (start2 < end2 && /[\s("'“‘<]/.test(str[start2]))
    start2++;
  while (end2 > start2 && /[\s).,!?:;"'”’>]/.test(str[end2 - 1]))
    end2--;
  const text = str.slice(start2, end2);
  return email.test(text) || explicitUrl.test(text) || bareUrl.test(text);
};

// node_modules/compromise/src/1-one/tokenize/methods/02-terms/01-hyphens.js
var hasHyphen2 = function(str, model3) {
  const parts = str.split(/[-–—]/);
  if (parts.length <= 1) {
    return false;
  }
  if (isWebToken(str)) {
    return false;
  }
  const { prefixes, suffixes } = model3.one;
  if (parts[0].length === 1 && /[a-z]/i.test(parts[0])) {
    return false;
  }
  if (Object.hasOwn(prefixes, parts[0])) {
    return false;
  }
  parts[1] = parts[1].trim().replace(/[.?!]$/, "");
  if (Object.hasOwn(suffixes, parts[1])) {
    return false;
  }
  const reg = /^([a-z\u00C0-\u00FF`"'/]+)[-–—]([a-z0-9\u00C0-\u00FF].*)/i;
  if (reg.test(str) === true) {
    return true;
  }
  const reg2 = /^[('"]?([0-9]{1,4})[-–—]([a-z\u00C0-\u00FF`"'/-]+[)'"]?$)/i;
  if (reg2.test(str) === true) {
    return true;
  }
  return false;
};
var splitHyphens2 = function(word) {
  const arr = [];
  const hyphens = word.split(/[-–—]/);
  let whichDash = "-";
  const found = word.match(/[-–—]/);
  if (found && found[0]) {
    whichDash = found;
  }
  for (let o2 = 0;o2 < hyphens.length; o2++) {
    if (o2 === hyphens.length - 1) {
      arr.push(hyphens[o2]);
    } else {
      arr.push(hyphens[o2] + whichDash);
    }
  }
  return arr;
};

// node_modules/compromise/src/1-one/tokenize/methods/02-terms/03-ranges.js
var combineRanges = function(arr) {
  const startRange = /^[0-9]{1,4}(:[0-9][0-9])?([a-z]{1,2})? ?[-–—] ?$/;
  const endRange = /^[0-9]{1,4}([a-z]{1,2})? ?$/;
  for (let i3 = 0;i3 < arr.length - 1; i3 += 1) {
    if (arr[i3 + 1] && startRange.test(arr[i3]) && endRange.test(arr[i3 + 1])) {
      arr[i3] = arr[i3] + arr[i3 + 1];
      arr[i3 + 1] = null;
    }
  }
  return arr;
};
var _03_ranges_default = combineRanges;

// node_modules/compromise/src/1-one/tokenize/methods/02-terms/02-slashes.js
var isSlash = /\p{L} ?\/ ?\p{L}+$/u;
var combineSlashes = function(arr) {
  for (let i3 = 1;i3 < arr.length - 1; i3++) {
    if (isSlash.test(arr[i3])) {
      arr[i3 - 1] += arr[i3] + arr[i3 + 1];
      arr[i3] = null;
      arr[i3 + 1] = null;
    }
  }
  return arr;
};
var _02_slashes_default = combineSlashes;

// node_modules/compromise/src/1-one/tokenize/methods/02-terms/index.js
var wordlike = /\S/;
var isBoundary = /^[!?.]+$/;
var naiiveSplit = /(\S+)/;
var notWord = [
  ".",
  "?",
  "!",
  ":",
  ";",
  "-",
  "–",
  "—",
  "--",
  "...",
  "(",
  ")",
  "[",
  "]",
  '"',
  "'",
  "`",
  "«",
  "»",
  "*",
  "•"
];
notWord = notWord.reduce((h2, c2) => {
  h2[c2] = true;
  return h2;
}, {});
var splitWords = function(str, model3) {
  let result = [];
  let arr = [];
  str ||= "";
  if (typeof str === "number") {
    str = String(str);
  }
  if (Array.isArray(str)) {
    return str;
  }
  const words = str.split(naiiveSplit);
  for (let i3 = 0;i3 < words.length; i3++) {
    if (hasHyphen2(words[i3], model3) === true) {
      arr = arr.concat(splitHyphens2(words[i3]));
      continue;
    }
    arr.push(words[i3]);
  }
  let carry = "";
  for (let i3 = 0;i3 < arr.length; i3++) {
    const word = arr[i3];
    if (wordlike.test(word) === true && Object.hasOwn(notWord, word) === false && isBoundary.test(word) === false) {
      if (result.length > 0) {
        result[result.length - 1] += carry;
        result.push(word);
      } else {
        result.push(carry + word);
      }
      carry = "";
    } else {
      carry += word;
    }
  }
  if (carry) {
    if (result.length === 0) {
      result[0] = "";
    }
    result[result.length - 1] += carry;
  }
  result = _02_slashes_default(result);
  result = _03_ranges_default(result);
  result = result.filter((s2) => s2);
  return result;
};
var _02_terms_default = splitWords;

// node_modules/compromise/src/1-one/tokenize/methods/03-whitespace/tokenize.js
var isLetter = /\p{Letter}/u;
var isNumber = /[\p{Number}\p{Currency_Symbol}]/u;
var hasAcronym = /^[a-z]\.([a-z]\.)+/i;
var chillin = /[sn]['’]$/;
var isFullNumber = /^[(+\-]?\d+(th|st|nd|rd)?[)+\-]?$/;
var normalizePunctuation = function(str, model3) {
  const { prePunctuation, postPunctuation, emoticons } = model3.one;
  const original = str;
  let pre = "";
  let post = "";
  const chars = Array.from(str);
  let start2 = 0;
  let end2 = chars.length;
  if (Object.hasOwn(emoticons, str.trim())) {
    return { str: str.trim(), pre, post: " " };
  }
  while (start2 < end2) {
    const c2 = chars[start2];
    if (prePunctuation[c2] === true) {
      break;
    }
    if ((c2 === "+" || c2 === "-" || c2 === "(") && isFullNumber.test(str.trim())) {
      break;
    }
    if (c2 === "'" && c2.length === 3 && isNumber.test(chars[start2 + 1])) {
      break;
    }
    if (isLetter.test(c2) || isNumber.test(c2)) {
      break;
    }
    start2++;
  }
  while (end2 > start2) {
    const c2 = chars[end2 - 1];
    if (postPunctuation[c2] === true) {
      break;
    }
    if (isLetter.test(c2) || isNumber.test(c2)) {
      break;
    }
    if (c2 === "." && hasAcronym.test(original) === true) {
      break;
    }
    if (c2 === "'" && chillin.test(original) === true) {
      break;
    }
    if ((c2 === "+" || c2 === ")") && isFullNumber.test(str.trim())) {
      break;
    }
    end2--;
  }
  pre = chars.slice(0, start2).join("");
  post = chars.slice(end2).join("");
  str = chars.slice(start2, end2).join("");
  if (str === "") {
    let last = original.length;
    while (last > 0 && original[last - 1] === " ")
      last--;
    post = original.slice(last);
    str = original.slice(0, last);
    pre = "";
  }
  return { str, pre, post };
};
var tokenize_default = normalizePunctuation;

// node_modules/compromise/src/1-one/tokenize/methods/03-whitespace/index.js
var parseTerm = (txt, model3) => {
  const { str, pre, post } = tokenize_default(txt, model3);
  const parsed = {
    text: str,
    pre,
    post,
    tags: new Set
  };
  return parsed;
};
var _03_whitespace_default = parseTerm;

// node_modules/compromise/src/1-one/tokenize/methods/unicode.js
var killUnicode = function(str, world2) {
  const unicode = world2.model.one.unicode || {};
  str ||= "";
  const chars = str.split("");
  chars.forEach((s2, i3) => {
    if (unicode[s2]) {
      chars[i3] = unicode[s2];
    }
  });
  return chars.join("");
};
var unicode_default = killUnicode;

// node_modules/compromise/src/1-one/tokenize/compute/normal/01-cleanup.js
var trimPunctuation = (str, punctuation) => {
  let end2 = str.length;
  while (end2 > 0 && punctuation.test(str[end2 - 1]))
    end2--;
  return str.slice(0, end2);
};
var clean = function(str) {
  str ||= "";
  str = str.toLowerCase();
  str = str.trim();
  const original = str;
  str = trimPunctuation(str, /[,;.!?]/);
  str = str.replaceAll("…", "...");
  str = str.replaceAll("–", "-");
  if (/^[:;]/.test(str) === false) {
    str = trimPunctuation(str, /[",.!:;?)]/);
    str = str.replace(/^['"(]+/g, "");
  }
  str = str.replace(/[\u200B-\u200D\uFEFF]/g, "");
  str = str.trim();
  if (str === "") {
    str = original;
  }
  str = str.replace(/([0-9]),([0-9])/g, "$1$2");
  return str;
};
var _01_cleanup_default = clean;

// node_modules/compromise/src/1-one/tokenize/compute/normal/02-acronyms.js
var periodAcronym = /^([A-Z]\.)+[A-Z]?,?$/;
var oneLetterAcronym = /^[A-Z]\.,?$/;
var noPeriodAcronym = /^[A-Z]{2,}('s|,)?$/;
var lowerCaseAcronym = /^([a-z]\.)+[a-z]\.?$/;
var isAcronym = function(str) {
  if (periodAcronym.test(str) === true) {
    return true;
  }
  if (lowerCaseAcronym.test(str) === true) {
    return true;
  }
  if (oneLetterAcronym.test(str) === true) {
    return true;
  }
  if (noPeriodAcronym.test(str) === true) {
    return true;
  }
  return false;
};
var doAcronym = function(str) {
  if (isAcronym(str)) {
    str = str.replace(/\./g, "");
  }
  return str;
};
var _02_acronyms_default = doAcronym;

// node_modules/compromise/src/1-one/tokenize/compute/normal/index.js
var normalize = function(term, world2) {
  const killUnicode2 = world2.methods.one.killUnicode;
  let str = term.text || "";
  str = _01_cleanup_default(str);
  str = killUnicode2(str, world2);
  str = _02_acronyms_default(str);
  term.normal = str;
};
var normal_default = normalize;

// node_modules/compromise/src/1-one/tokenize/methods/parse.js
var parse2 = function(input, world2) {
  const { methods: methods16, model: model3 } = world2;
  const { splitSentences: splitSentences2, splitTerms, splitWhitespace } = methods16.one.tokenize;
  input ||= "";
  const sentences = splitSentences2(input, world2);
  input = sentences.map((txt) => {
    let terms = splitTerms(txt, model3);
    terms = terms.map((t3) => splitWhitespace(t3, model3));
    terms.forEach((t3) => {
      normal_default(t3, world2);
    });
    return terms;
  });
  return input;
};
var parse_default = parse2;

// node_modules/compromise/src/1-one/tokenize/methods/01-sentences/is-sentence.js
var isAcronym2 = /[ .][A-Z]\.? *$/i;
var hasEllipse = /(?:\u2026|\.{2}) *$/;
var hasLetter2 = /\p{L}/u;
var hasPeriod = /\. *$/;
var leadInit = /^[A-Z]\. $/;
var isSentence = function(str, abbrevs) {
  if (hasLetter2.test(str) === false) {
    return false;
  }
  if (isAcronym2.test(str) === true) {
    return false;
  }
  if (str.length === 3 && leadInit.test(str)) {
    return false;
  }
  if (hasEllipse.test(str) === true) {
    return false;
  }
  const txt = str.replace(/[.!?\u203D\u2E18\u203C\u2047-\u2049] *$/, "");
  const words = txt.split(" ");
  const lastWord = words[words.length - 1].toLowerCase();
  if (Object.hasOwn(abbrevs, lastWord) === true && hasPeriod.test(str) === true) {
    return false;
  }
  return true;
};
var is_sentence_default = isSentence;

// node_modules/compromise/src/1-one/tokenize/methods/index.js
var methods_default8 = {
  one: {
    killUnicode: unicode_default,
    tokenize: {
      splitSentences: _01_sentences_default,
      isSentence: is_sentence_default,
      splitTerms: _02_terms_default,
      splitWhitespace: _03_whitespace_default,
      fromString: parse_default
    }
  }
};

// node_modules/compromise/src/1-one/tokenize/model/aliases.js
var aliases = {
  "&": "and",
  "@": "at",
  "%": "percent",
  plz: "please",
  bein: "being"
};
var aliases_default = aliases;

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/misc.js
var misc_default = [
  "approx",
  "apt",
  "bc",
  "cyn",
  "eg",
  "esp",
  "est",
  "etc",
  "ex",
  "exp",
  "prob",
  "pron",
  "gal",
  "min",
  "pseud",
  "fig",
  "jd",
  "lat",
  "lng",
  "vol",
  "fm",
  "def",
  "misc",
  "plz",
  "ea",
  "ps",
  "sec",
  "pt",
  "pref",
  "pl",
  "pp",
  "qt",
  "fr",
  "sq",
  "nee",
  "ss",
  "tel",
  "temp",
  "vet",
  "ver",
  "fem",
  "masc",
  "eng",
  "adj",
  "vb",
  "rb",
  "inf",
  "situ",
  "vivo",
  "vitro",
  "wr"
];

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/honorifics.js
var honorifics_default = [
  "adj",
  "adm",
  "adv",
  "asst",
  "atty",
  "bldg",
  "brig",
  "capt",
  "cmdr",
  "comdr",
  "cpl",
  "det",
  "dr",
  "esq",
  "gen",
  "gov",
  "hon",
  "jr",
  "llb",
  "lt",
  "maj",
  "messrs",
  "mlle",
  "mme",
  "mr",
  "mrs",
  "ms",
  "mstr",
  "phd",
  "prof",
  "pvt",
  "rep",
  "reps",
  "res",
  "rev",
  "sen",
  "sens",
  "sfc",
  "sgt",
  "sir",
  "sr",
  "supt",
  "surg"
];

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/months.js
var months_default = ["jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec"];

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/nouns.js
var nouns_default = [
  "ad",
  "al",
  "arc",
  "ba",
  "bl",
  "ca",
  "cca",
  "col",
  "corp",
  "ft",
  "fy",
  "ie",
  "lit",
  "ma",
  "md",
  "pd",
  "tce"
];

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/organizations.js
var organizations_default = ["dept", "univ", "assn", "bros", "inc", "ltd", "co"];

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/places.js
var places_default = [
  "rd",
  "st",
  "dist",
  "mt",
  "ave",
  "blvd",
  "cl",
  "cres",
  "hwy",
  "ariz",
  "cal",
  "calif",
  "colo",
  "conn",
  "fla",
  "fl",
  "ga",
  "ida",
  "ia",
  "kan",
  "kans",
  "minn",
  "neb",
  "nebr",
  "okla",
  "penna",
  "penn",
  "pa",
  "dak",
  "tenn",
  "tex",
  "ut",
  "vt",
  "va",
  "wis",
  "wisc",
  "wy",
  "wyo",
  "usafa",
  "alta",
  "ont",
  "que",
  "sask"
];

// node_modules/compromise/src/1-one/tokenize/model/abbreviations/units.js
var units_default = [
  "dl",
  "ml",
  "gal",
  "qt",
  "pt",
  "tbl",
  "tsp",
  "tbsp",
  "km",
  "dm",
  "cm",
  "mm",
  "mi",
  "td",
  "hr",
  "hrs",
  "kg",
  "hg",
  "dg",
  "cg",
  "mg",
  "µg",
  "lb",
  "oz",
  "sq ft",
  "hz",
  "mps",
  "mph",
  "kmph",
  "kb",
  "mb",
  "tb",
  "lx",
  "lm",
  "fl oz",
  "yb"
];

// node_modules/compromise/src/1-one/tokenize/model/lexicon.js
var list = [
  [misc_default],
  [units_default, "Unit"],
  [nouns_default, "Noun"],
  [honorifics_default, "Honorific"],
  [months_default, "Month"],
  [organizations_default, "Organization"],
  [places_default, "Place"]
];
var abbreviations = {};
var lexicon2 = {};
list.forEach((a2) => {
  a2[0].forEach((w) => {
    abbreviations[w] = true;
    lexicon2[w] = "Abbreviation";
    if (a2[1] !== undefined) {
      lexicon2[w] = [lexicon2[w], a2[1]];
    }
  });
});

// node_modules/compromise/src/1-one/tokenize/model/prefixes.js
var prefixes_default = [
  "anti",
  "bi",
  "co",
  "contra",
  "de",
  "extra",
  "infra",
  "inter",
  "intra",
  "macro",
  "micro",
  "mis",
  "mono",
  "multi",
  "peri",
  "pre",
  "pro",
  "proto",
  "pseudo",
  "re",
  "sub",
  "supra",
  "trans",
  "tri",
  "un",
  "out",
  "ex"
].reduce((h2, str) => {
  h2[str] = true;
  return h2;
}, {});

// node_modules/compromise/src/1-one/tokenize/model/suffixes.js
var suffixes_default = {
  like: true,
  ish: true,
  less: true,
  able: true,
  elect: true,
  type: true,
  designate: true
};

// node_modules/compromise/src/1-one/tokenize/model/unicode.js
var compact = {
  "!": "¡",
  "?": "¿Ɂ",
  '"': '“”"❝❞',
  "'": "‘‛❛❜’",
  "-": "—–",
  a: "ªÀÁÂÃÄÅàáâãäåĀāĂăĄąǍǎǞǟǠǡǺǻȀȁȂȃȦȧȺΆΑΔΛάαλАаѦѧӐӑӒӓƛæ",
  b: "ßþƀƁƂƃƄƅɃΒβϐϦБВЪЬвъьѢѣҌҍ",
  c: "¢©ÇçĆćĈĉĊċČčƆƇƈȻȼͻͼϲϹϽϾСсєҀҁҪҫ",
  d: "ÐĎďĐđƉƊȡƋƌ",
  e: "ÈÉÊËèéêëĒēĔĕĖėĘęĚěƐȄȅȆȇȨȩɆɇΈΕΞΣέεξϵЀЁЕеѐёҼҽҾҿӖӗễ",
  f: "ƑƒϜϝӺӻҒғſ",
  g: "ĜĝĞğĠġĢģƓǤǥǦǧǴǵ",
  h: "ĤĥĦħƕǶȞȟΉΗЂЊЋНнђћҢңҤҥҺһӉӊ",
  I: "ÌÍÎÏ",
  i: "ìíîïĨĩĪīĬĭĮįİıƖƗȈȉȊȋΊΐΪίιϊІЇіїi̇",
  j: "ĴĵǰȷɈɉϳЈј",
  k: "ĶķĸƘƙǨǩΚκЌЖКжкќҚқҜҝҞҟҠҡ",
  l: "ĹĺĻļĽľĿŀŁłƚƪǀǏǐȴȽΙӀӏ",
  m: "ΜϺϻМмӍӎ",
  n: "ÑñŃńŅņŇňŉŊŋƝƞǸǹȠȵΝΠήηϞЍИЙЛПийлпѝҊҋӅӆӢӣӤӥπ",
  o: "ÒÓÔÕÖØðòóôõöøŌōŎŏŐőƟƠơǑǒǪǫǬǭǾǿȌȍȎȏȪȫȬȭȮȯȰȱΌΘΟθοσόϕϘϙϬϴОФоѲѳӦӧӨөӪӫ",
  p: "ƤΡρϷϸϼРрҎҏÞ",
  q: "Ɋɋ",
  r: "ŔŕŖŗŘřƦȐȑȒȓɌɍЃГЯгяѓҐґ",
  s: "ŚśŜŝŞşŠšƧƨȘșȿЅѕ",
  t: "ŢţŤťŦŧƫƬƭƮȚțȶȾΓΤτϮТт",
  u: "ÙÚÛÜùúûüŨũŪūŬŭŮůŰűŲųƯưƱƲǓǔǕǖǗǘǙǚǛǜȔȕȖȗɄΰυϋύ",
  v: "νѴѵѶѷ",
  w: "ŴŵƜωώϖϢϣШЩшщѡѿ",
  x: "×ΧχϗϰХхҲҳӼӽӾӿ",
  y: "ÝýÿŶŷŸƳƴȲȳɎɏΎΥΫγψϒϓϔЎУучўѰѱҮүҰұӮӯӰӱӲӳ",
  z: "ŹźŻżŽžƵƶȤȥɀΖ"
};
var unicode = {};
Object.keys(compact).forEach(function(k2) {
  compact[k2].split("").forEach(function(s2) {
    unicode[s2] = k2;
  });
});
for (let i3 = 33;i3 <= 126; i3 += 1) {
  unicode[String.fromCharCode(i3 + 65248)] = String.fromCharCode(i3);
}
var unicode_default2 = unicode;

// node_modules/compromise/src/1-one/tokenize/model/punctuation.js
var prePunctuation = {
  "#": true,
  "@": true,
  _: true,
  "°": true,
  "​": true,
  "‌": true,
  "‍": true,
  "\uFEFF": true
};
var postPunctuation = {
  "%": true,
  _: true,
  "°": true,
  "​": true,
  "‌": true,
  "‍": true,
  "\uFEFF": true
};
var emoticons = {
  "<3": true,
  "</3": true,
  "<\\3": true,
  ":^P": true,
  ":^p": true,
  ":^O": true,
  ":^3": true
};

// node_modules/compromise/src/1-one/tokenize/model/index.js
var model_default2 = {
  one: {
    aliases: aliases_default,
    abbreviations,
    prefixes: prefixes_default,
    suffixes: suffixes_default,
    prePunctuation,
    postPunctuation,
    lexicon: lexicon2,
    unicode: unicode_default2,
    emoticons
  }
};

// node_modules/compromise/src/1-one/tokenize/compute/alias.js
var hasSlash = /\//;
var hasDomain = /[a-z]\.[a-z]/i;
var isMath = /[0-9]/;
var addAliases = function(term, world2) {
  const str = term.normal || term.text || term.machine;
  const aliases2 = world2.model.one.aliases;
  if (Object.hasOwn(aliases2, str)) {
    term.alias ||= [];
    term.alias.push(aliases2[str]);
  }
  if (hasSlash.test(str) && !hasDomain.test(str) && !isMath.test(str)) {
    const arr = str.split(hasSlash);
    if (arr.length <= 3) {
      arr.forEach((word) => {
        word = word.trim();
        if (word !== "") {
          term.alias ||= [];
          term.alias.push(word);
        }
      });
    }
  }
  return term;
};
var alias_default = addAliases;

// node_modules/compromise/src/1-one/tokenize/compute/machine.js
var hasDash3 = /^\p{Letter}+-\p{Letter}+$/u;
var doMachine = function(term) {
  let str = term.implicit || term.normal || term.text;
  str = str.replace(/['’]s$/, "");
  str = str.replace(/s['’]$/, "s");
  str = str.replace(/([aeiou][ktrp])in'$/, "$1ing");
  if (hasDash3.test(str)) {
    str = str.replace(/-/g, "");
  }
  str = str.replace(/^[#@]/, "");
  if (str !== term.normal) {
    term.machine = str;
  }
};
var machine_default = doMachine;

// node_modules/compromise/src/1-one/tokenize/compute/freq.js
var freq = function(view) {
  const docs = view.docs;
  const counts = Object.create(null);
  for (let i3 = 0;i3 < docs.length; i3 += 1) {
    for (let t3 = 0;t3 < docs[i3].length; t3 += 1) {
      const term = docs[i3][t3];
      const word = term.machine || term.normal;
      counts[word] ??= 0;
      counts[word] += 1;
    }
  }
  for (let i3 = 0;i3 < docs.length; i3 += 1) {
    for (let t3 = 0;t3 < docs[i3].length; t3 += 1) {
      const term = docs[i3][t3];
      const word = term.machine || term.normal;
      term.freq = counts[word];
    }
  }
};
var freq_default = freq;

// node_modules/compromise/src/1-one/tokenize/compute/offset.js
var offset = function(view) {
  let elapsed = 0;
  let index2 = 0;
  const docs = view.document;
  for (let i3 = 0;i3 < docs.length; i3 += 1) {
    for (let t3 = 0;t3 < docs[i3].length; t3 += 1) {
      const term = docs[i3][t3];
      term.offset = {
        index: index2,
        start: elapsed + term.pre.length,
        length: term.text.length
      };
      elapsed += term.pre.length + term.text.length + term.post.length;
      index2 += 1;
    }
  }
};
var offset_default = offset;

// node_modules/compromise/src/1-one/tokenize/compute/reindex.js
var index2 = function(view) {
  const document = view.document;
  for (let n2 = 0;n2 < document.length; n2 += 1) {
    for (let i3 = 0;i3 < document[n2].length; i3 += 1) {
      document[n2][i3].index = [n2, i3];
    }
  }
};
var reindex_default = index2;

// node_modules/compromise/src/1-one/tokenize/compute/wordCount.js
var wordCount2 = function(view) {
  let n2 = 0;
  const docs = view.docs;
  for (let i3 = 0;i3 < docs.length; i3 += 1) {
    for (let t3 = 0;t3 < docs[i3].length; t3 += 1) {
      if (docs[i3][t3].normal === "") {
        continue;
      }
      n2 += 1;
      docs[i3][t3].wordCount = n2;
    }
  }
};
var wordCount_default = wordCount2;

// node_modules/compromise/src/1-one/tokenize/compute/index.js
var termLoop = function(view, fn) {
  const docs = view.docs;
  for (let i3 = 0;i3 < docs.length; i3 += 1) {
    for (let t3 = 0;t3 < docs[i3].length; t3 += 1) {
      fn(docs[i3][t3], view.world);
    }
  }
};
var methods16 = {
  alias: (view) => termLoop(view, alias_default),
  machine: (view) => termLoop(view, machine_default),
  normal: (view) => termLoop(view, normal_default),
  freq: freq_default,
  offset: offset_default,
  index: reindex_default,
  wordCount: wordCount_default
};
var compute_default7 = methods16;

// node_modules/compromise/src/1-one/tokenize/plugin.js
var plugin_default12 = {
  compute: compute_default7,
  methods: methods_default8,
  model: model_default2,
  hooks: ["alias", "machine", "index", "id"]
};

// node_modules/compromise/src/1-one/typeahead/compute.js
var typeahead = function(view) {
  const prefixes = view.model.one.typeahead;
  const docs = view.docs;
  if (docs.length === 0 || Object.keys(prefixes).length === 0) {
    return;
  }
  const lastTerm = docs.at(-1)?.at(-1);
  if (!lastTerm || lastTerm.post) {
    return;
  }
  if (Object.hasOwn(prefixes, lastTerm.normal)) {
    const found = prefixes[lastTerm.normal];
    lastTerm.implicit = found;
    lastTerm.machine = found;
    lastTerm.typeahead = true;
    if (view.compute.preTagger) {
      view.last().unTag("*").compute(["lexicon", "preTagger"]);
    }
  }
};
var compute_default8 = { typeahead };

// node_modules/compromise/src/1-one/typeahead/api.js
var autoFill = function() {
  const docs = this.docs;
  if (docs.length === 0) {
    return this;
  }
  const term = docs.at(-1)?.at(-1);
  if (term?.typeahead === true && term.machine) {
    term.text = term.machine;
    term.normal = term.machine;
  }
  return this;
};
var api2 = function(View2) {
  View2.prototype.autoFill = autoFill;
};
var api_default9 = api2;

// node_modules/compromise/src/1-one/typeahead/lib/allPrefixes.js
var getPrefixes = function(arr, opts2, world2) {
  let index3 = {};
  const collisions = [];
  const existing = world2.prefixes || {};
  arr.forEach((str) => {
    str = str.toLowerCase().trim();
    let max2 = str.length;
    if (opts2.max && max2 > opts2.max) {
      max2 = opts2.max;
    }
    for (let size = opts2.min;size < max2; size += 1) {
      const prefix3 = str.substring(0, size);
      if (opts2.safe && Object.hasOwn(world2.model.one.lexicon, prefix3)) {
        continue;
      }
      if (Object.hasOwn(existing, prefix3) === true) {
        collisions.push(prefix3);
        continue;
      }
      if (Object.hasOwn(index3, prefix3) === true) {
        collisions.push(prefix3);
        continue;
      }
      index3[prefix3] = str;
    }
  });
  index3 = { ...existing, ...index3 };
  collisions.forEach((str) => {
    delete index3[str];
  });
  return index3;
};
var allPrefixes_default = getPrefixes;

// node_modules/compromise/src/1-one/typeahead/lib/index.js
var isObject7 = (val) => {
  return Object.prototype.toString.call(val) === "[object Object]";
};
var defaults2 = {
  safe: true,
  min: 3
};
var prepare = function(words = [], opts2 = {}) {
  const model3 = this.model();
  opts2 = { ...defaults2, ...opts2 };
  if (isObject7(words)) {
    Object.assign(model3.one.lexicon, words);
    words = Object.keys(words);
  }
  const prefixes = allPrefixes_default(words, opts2, this.world());
  Object.keys(prefixes).forEach((str) => {
    if (Object.hasOwn(model3.one.typeahead, str)) {
      delete model3.one.typeahead[str];
      return;
    }
    model3.one.typeahead[str] = prefixes[str];
  });
  return this;
};
var lib_default5 = {
  typeahead: prepare
};

// node_modules/compromise/src/1-one/typeahead/plugin.js
var model3 = {
  one: {
    typeahead: {}
  }
};
var plugin_default13 = {
  model: model3,
  api: api_default9,
  lib: lib_default5,
  compute: compute_default8,
  hooks: ["typeahead"]
};

// node_modules/compromise/src/one.js
nlp_default.extend(plugin_default2);
nlp_default.extend(plugin_default8);
nlp_default.extend(plugin_default7);
nlp_default.extend(plugin_default9);
nlp_default.extend(plugin_default11);
nlp_default.plugin(plugin_default3);
nlp_default.extend(plugin_default12);
nlp_default.extend(plugin_default4);
nlp_default.plugin(plugin_default);
nlp_default.extend(plugin_default6);
nlp_default.extend(plugin_default13);
nlp_default.extend(plugin_default5);
nlp_default.extend(plugin_default10);
var one_default = nlp_default;

// node_modules/compromise/src/2-two/preTagger/model/irregulars/plurals.js
var plurals_default = {
  addendum: "addenda",
  corpus: "corpora",
  criterion: "criteria",
  curriculum: "curricula",
  genus: "genera",
  memorandum: "memoranda",
  opus: "opera",
  ovum: "ova",
  phenomenon: "phenomena",
  referendum: "referenda",
  alga: "algae",
  alumna: "alumnae",
  antenna: "antennae",
  formula: "formulae",
  larva: "larvae",
  nebula: "nebulae",
  vertebra: "vertebrae",
  analysis: "analyses",
  axis: "axes",
  diagnosis: "diagnoses",
  parenthesis: "parentheses",
  prognosis: "prognoses",
  synopsis: "synopses",
  thesis: "theses",
  neurosis: "neuroses",
  appendix: "appendices",
  index: "indices",
  matrix: "matrices",
  ox: "oxen",
  sex: "sexes",
  alumnus: "alumni",
  bacillus: "bacilli",
  cactus: "cacti",
  fungus: "fungi",
  hippopotamus: "hippopotami",
  libretto: "libretti",
  modulus: "moduli",
  nucleus: "nuclei",
  octopus: "octopi",
  radius: "radii",
  stimulus: "stimuli",
  syllabus: "syllabi",
  cookie: "cookies",
  calorie: "calories",
  auntie: "aunties",
  movie: "movies",
  pie: "pies",
  rookie: "rookies",
  tie: "ties",
  zombie: "zombies",
  leaf: "leaves",
  loaf: "loaves",
  thief: "thieves",
  foot: "feet",
  goose: "geese",
  tooth: "teeth",
  beau: "beaux",
  chateau: "chateaux",
  tableau: "tableaux",
  bus: "buses",
  gas: "gases",
  circus: "circuses",
  crisis: "crises",
  virus: "viruses",
  database: "databases",
  excuse: "excuses",
  abuse: "abuses",
  avocado: "avocados",
  barracks: "barracks",
  child: "children",
  clothes: "clothes",
  echo: "echoes",
  embargo: "embargoes",
  epoch: "epochs",
  deer: "deer",
  halo: "halos",
  man: "men",
  woman: "women",
  mosquito: "mosquitoes",
  mouse: "mice",
  person: "people",
  quiz: "quizzes",
  rodeo: "rodeos",
  shoe: "shoes",
  sombrero: "sombreros",
  stomach: "stomachs",
  tornado: "tornados",
  tuxedo: "tuxedos",
  volcano: "volcanoes"
};

// node_modules/compromise/src/2-two/preTagger/model/lexicon/_data.js
var _data_default = {
  Comparative: "true¦bett1f0;arth0ew0in0;er",
  Superlative: "true¦earlier",
  PresentTense: "true¦bests,sounds",
  Condition: "true¦lest,unless",
  PastTense: "true¦:d1emac,nageb,tn0;aem,ew;ah,e1i0;as,d;gsm,il,leenk,pael",
  Participle: "true¦:e02gnu00knuZmuws,n2t0;hguos,li0maerd;ps,ub;e8ials,ro7ugeb,w0;ard5e4o0;hs,l2r0s;g0htN;!tZ;b,f;rFs;!htiw;t,ws;ddiLeIkDlBs9t3v0;i1o0;rp,w;g2rd;ae4sah,t0;i1og0;!rG;b,rw0;!er;!b;ir0ohc;!a,pu;laf,o0;ts;a1o0;ps,w1;hs,sr6t1w0;!a;!reD;b,s0;!r0;eAof;br0h,r;of;rhs,s;lc,r0s;!w;no0vod;d1g0hs;!rednu;nu,re1t0;uo;vo",
  Gerund: "true¦accord0be0doin,go0result0stain0;ing",
  Expression: "true¦a0Yb0Uc0Sd0Oe0Mfarew0Lg0FhZjeez,lWmVnToOpLsJtIuFvEw7y0;a5e3i1u0;ck,p;kes,p0;ee,pee;a0p,s;!h;!a,h,y;a5h2o1t0;af,f;rd up,w;atsoever,e1o0;a,ops;e,w;hoo,t;ery w06oila;gh,h0;! 0h,m;huh,oh;here nPsk,ut tut;h0ic;eesh,hh,it,oo;ff,h1l0ow,sst;ease,s,z;ew,ooey;h1i,mg,o0uch,w,y;h,o,ps;! 0h;hTmy go0wT;d,sh;a7evertheless,o0;!pe;eh,mm;ah,eh,m1ol0;!s;ao,fao;aCeBi9o2u0;h,mph,rra0zzC;h,y;l1o0;r6y9;la,y0;! 0;c1moCsmok0;es;ow;!p hip hoor0;ay;ck,e,llo,y;ha1i,lleluj0;ah;!ha;ah,ee4o1r0;eat scott,r;l1od0sh; grief,bye;ly;! whiz;ell;e0h,t cetera,ureka,ww,xcuse me;k,p;'oh,a0rat,uh;m0ng;mit,n0;!it;mon,o0;ngratulations,wabunga;a2oo1r0tw,ye;avo,r;!ya;h,m; 1h0ka,las,men,rgh,ye;!a,em,h,oy;la",
  Negative: "true¦n0;ever,o0;n,t",
  QuestionWord: "true¦how3wh0;at,e1ich,o0y;!m,se;n,re; come,'s",
  Reflexive: "true¦h4it5my5o1the0your2;ir1m1;ne3ur0;sel0;f,ves;er0im0;self",
  Plural: "true¦dick0gre0ones,records;ens",
  "Unit|Noun": "true¦cEfDgChBinchAk9lb,m6newt5oz,p4qt,t1y0;ardEd;able1b0ea1sp;!l,sp;spo1;a,t,x;on9;!b,g,i1l,m,p0;h,s;!les;!b,elvin,g,m;!es;g,z;al,b;eet,oot,t;m,up0;!s",
  Value: "true¦a few",
  Imperative: "true¦bewa0come he0;re",
  "Plural|Verb": "true¦leaves",
  Demonym: "true¦:!1:#$%&()*:na,ra,ni,ro,il,ne,or;cid#leci,d$i#ps,e0Nh0Ki0Ek0Dn2o1ssiws,t0ysagF;aCiU;al,%p(if;a1e0;ireg2mkrC;buc,c04d#03e01hgfa,i5l4m2omas,rudnoh,uga$c1xet,y0;auga$p,bM)k;in;hsi0rQ;lg),ri;ametaug,euze)v,og#;a#hg,bSdPgMlJnBpoihte,r6s3t1v0;(Btal,urep;a0iah,pyge;*c;a,enod%,in1sur,u$lKy0;al9;ut;ag3e1o0t0Hys;dauce,vi;b8g0;in,la;lub,nuh;a4em$,i3o1&f(Fs0;ob;dec0*emDtse;am;arku,tselQ;bla,d&j,m1ri,uht0;(;anN*;a1iza0ognH;rb;mos,rt02ti;ew&n,l1&0;eg;eb;a0%,obm1;di%rt,hc,n0;ac;iman,m0rR;a0olP;g,z;liJp*ue,&0wbabmiz;k,pag%s;gu,wr;c*2i0;amH%mod,r0xem; otreup,ema,fa;om;avols,eerg;aht,d3hsedalg#b,learsi,#1qari,$taq,t0;arime,iawuk;mo,tsik0;ap;%h,u0;as;c1kazak,s0;ittocs,lew;ezc,)rf,tud;deCisBn8se0;l4manteiv,n0ugut&p;a1i0;hc;bel,dus,p0wiat;aj;agen1ogn0;oc;es;ad,i0;pp(ihp,t)g0;$;sua;ws",
  Organization: "true¦!1:#$%&()*+-.<=>?@[]^_`~:on,er,an,le,ar,re,da,st,il,e ,in,en,te,ca,na,al,to,li,or,de,s ;0:4Q;a3Tb3Bc2Od2He2Df27g1Zh1Ti1Pj1Nk1Ll1Gm12n0Po0Mp0Cqu0Br02sTtHuCv9w3xiaomi,y1;amaha,m?,ou1w?;gov,tube;a4e2iki1_ld trad._g%izati#;&aRpedia;ll~f(go,+1;field,<ghouse;l1rn$ bros;g)=s,l +)et jour@l,m1E;% h[O$iz#,isa,o1;*f#e,l1;kswagMvo;b4kip,n2ps,s1;a ]*y,ps;esco,i1;&v$,>d @ti#s;$,s; mobi&,aco beRd bOe9gi fri*ys,h3im h_t#s,mz,o1witt$;shiba,y1;ota,~r us;.1< ^zzy;b3c(p=3J*-y ma-,gues~w2hol^0s1w2;mash<g pumpk<s,up)m0;ho;ea1lack eyed peas,yrds;ch boys,tl0;l2n3Qs1xa~<+rum=ts;co,la m1F;ef#i?,us;a8ci=]logy,e5iem=s,mirnoff,np,o3pic.gir6qu(e0Ata1ub(u;rbuc1]-;ks;ny,undg(d1;=;a2x pi+o1;ls;g1Wrs;feway,<sburys,&sf_ce,msung;adiohead,b8e4o1y%air;m% empi),y[ 1;b1dutch she4;%k;a3d 1max,vl#;bu1c2Ahot ch-i pepp$s,lob+$;ll;d$~dige+,l madrid;c,s;%tas,iznos;a8bs,e5fiz$,h-ip4i3r1;emi$ 1ud=ti[;&agTo-;nk floyd,zza hut; m_rBs;psi2tro1ugeot;bras,ch<a,@s;!co;l%tir,n1yp[; 2as#ic,*2P;ld @vy,pec,r%g.ju^2xf1;am;us;aAb9e6fl,h5i4o1sa,vid3wa;k2t) *me,v(t1;is;ia;ke,nt=do,ss%,vZ;l,s;c,+&,tf^x,w1; 1sweek;kid~# th.block,y_k0D;a,c;ndos,s2t1;i#[ a?2Po,we+;a,c(,*q;aDcd#[Ce9i6lb,o3tv,y1;spa1;ce;b-,ns%],ody blu0t1;&y cr1_0T;ue;c2t1;as,subisO;hel<,rosoft;di?2rce`~b=z,t[^1;?;id,);ds;c~m-k,t>l,z*;a3e1g,itt& ?es(s; o)[,novo,x1;is,m(k,us; 1bour p(ty;p)sse,z boy;atv,fc,kk,lm,m1o*k;(t;iffy lube,oy divisi#,pm_g%1sa;! chase;bm,hop,k3n1tv;g,>1;l,rpol;ea;a5ew&tt pack1Vi3o1sbc,yun*i;m.`p1n*;ot;tac1zbollah;hi;l^burt#,sbro;=$[ 6hq,ithub,l5mb,o2)= *y,u1;cci,n~n ros0;ldm% sachs,o1;dye1g&;(;axo smith kl<e,=coW;e&ctric,m1;o]rs;a5bi,c b(celo4*,e`x,i2&etwood mac,o1ri] lay;rd,xcY;at,fa,n%ci[1)+oZ; tim0;@;cebook,nni.mae;bay,sa,u3xx#1; m1m1;ob-;!rosceptics;aiml$,e5isney,o4u1;nk< d#u2p#t,r% dur1;%;ts;j,w j#0;a,f &pp12ll,pech.mo`,r spiegel,+<y'~chi1;ld;aJbc,hFiDloudflaCnn,o3r1;aigs^5eed=c.c&(wat$ )viv1ossra-;[;c7<ba6l4m1_s,+co;?2p1;aq;+;dplSg1;a>;se;a c1o ch%Q;ola;);a,sco1tigroup;! sy+ems;ev2i1;ck f- a,@ *-y;r1y;#;d2pit[ o1rl~jr;ne;bury,-l1;ac;aEbc,eBf9l5mw,ni,o1p,)xi>eU;ei3mb(diI+# 1;glo1pizza;be;ng;o2u.c1;roV;ckbu+$ vi`o,om<g*1;&; g1g1;oodriL;cht2.ge0rkshi) hathaw1;ay;el;c(di,idu,n%a )publ3s1xt5y5;f,k< robbi1;ns;ic;bYcTdidS$osmith,iRlKmEnheus$ busDol,pp&Ar6s4u3v2y1;$;is,#;di,]`sk;hl%d o1socia>d E;-;b3g2m1;co;os;ys; compu1be0;>1;rs;ch;c,d,$ic%3t1;!r1;ak; ex1;p)1;ss; 5?>l2ta1;ir;! lu1;ce1;nt;jaze$a,qae1;*;g,rbnb;as;/dc,a3$,tivisi#1;! b^zz1;(d;`my of sci=c0;es;ba",
  Possessive: "true¦its,my,our0thy;!s",
  "Noun|Verb": "true¦:!1:#$%&()*+-./<=>?@[]^_`~:ts,er,ps,rt,ed,hc,hs,ra,oc,ni,rc,xe,ca,ar,lf,na,el,ne,ro,us,op,rp;0:AN;1:AB;2:8S;3:AV;4:AI;bB7ci@p,dA3e60f5Xg5Oh50iks,k4Cl3Rm3In2Zo2Yp2Er1Ks19tRwNxKy7z5;tilb,z5;aj,u7X;aFbbol,dEeCl9p8r7spoib,t6v5;[,];ip,+p;c,f,^w;-,s;f,la6p5;$,p_;r,t;k5~,vr_;!nom;em1u#;l5p,r%,#;(,p8J;a6(.,i5ob;f,m;t,w;alc,e6o5;*,l6Vns,rht,v;iv5/s;!$,ret.;a0Jbuod,c0Ce0Af07hgi05iZlYnMoKpmetta,rFs6t-yob,u5<t;b(,c;aBe9i8o7u5;ah<,b,l,r5;!ht,t;c,ob,p,rf;l,ssa,wt;gid,r5t7Iuq1v+h;!et.;c5o3Rr2X;!daorb,$of;a8e7o5u0;fm0p5s1;$,p_,<;s6Rvn0;d,),p,#4;ir,o5%,&,vip;b,l,r;aEe9i8u5;ah,h,o5;c5m;!=;ap,h,`,~;c=,i^,m6r,sn0t5;ap,.;[p5g>f,i8Am0ucod;m5p_;i,-;lp,r5;!+w;eb,_1;aw,b9d$c,f8h,l7m6p,rem,s5_;iv,`(;il,m0ov,rep;%,s;!e]b;!ih<,^;f,l5;(,hgih;>6i5;g,*,l,rd;c,d;b,g5k+m,n,p,rg1s;dub,+t;aAe6i?n0u5;dn0r#n0;f7j5lgen,%1;b5$,o3;o,_;(,fe;!pmi,&<,tn0;bm0e6m^f,o5r;c,?;b,f(,h2Qp1&,s,ws;aEs6u5;cof,ovz(n1;apBe7i6o5uf;lg,/,t;k,m;c7m,n+h,r5ug;d5go3p,#;!da;=,o3;!revo,yb;g,ib;aWeDiaCo9u5;lb,o5%;b6l0m+,n9t,va5;f,?;al,+h;bal,)Al0n6rrim,sno%,t5va?;=f1inom;oh;!),p4;dKeJfHgGhtaew,mmah,n@m,pEtAv8w5;o6s5;@;?,p;i5-;*,uq;aw,l7n6s5tam;am,ig1;ec,u-];a,e*,if;m5s55;et;gi&,@;f5s@&;o,ub;),p,#;now,r5;o5um;!b,$;b,cs,e5#,w;b,f,g,t,w2;aMeKiElDmAo5s>g;h7m,o6p,r5t2;c,d,p;p,#;!s5;!k^w;a6u5;b,d,j,l7Op;c,#;eh,ug;d,h8l7r6s5t,z;!sog;!d,g,t;c,f,s;c,s5w;!^w;e5#;ls,/;c,[,l,m,ns,r5;!t,w;d1)e;aMeKgisJiEo9r7u6w5;ay,orf;g,r;e2Lu5;b,t4;it6ri,s5;a1i`;c6is5]m,seuq,uac;@&,`;nuf,ua;a6-,p2ur,w5;!t;g6),r5#;!d,t2;!+b;!(;dr5$cs,p;ub;b,cs,lp,ol,p2;aBe#,i9lif,ooz,r6u5;s,u=v;a6o5;f4#;!f,h0Cla;a5&;!lc;$5h,j,%,r3C;d,#;aMeGiDl7o5ruc;`,r5;tn0;a9e8i6o5;p,r2Tt;k,%,r5;d,g;ms,%,t,y;beye,c4f,#;a6c]p,o5;!f;b,f,m,s,t(;b9c<,dom,e8nn7snu0u6v5;a&,[;d,f;a),ut;f,hw,k,p,r;al;e5ngis,ri%,tot;d,p5s,v1;$,pa;aeRcI$t,lGnDooCr8s5;a6i5;hw,r;!m;a7ims,ow5;!t5;en;b,m1p2;b,h,l;a6i5;!l05rd,s,#;b,r;a5im;t2w;aAe9i7o5uf;d,*,l5m,nk,r;!b,f;k,l5p,&,t2w;!c;),rw;b,h2l,p,r6s,t5;s,ta;!c,t;l,p,rb;cHguGp>gotohp,s9t5;r7u6wo5;rg;om;ow;a9e?,i7u5;p,r5;!b,c;d,f,l5.f,w;$,`;b,c,h,l5m2/,w;f,%;al,-;aCe[,nA+9t6uo5ysp;ls,t;a6$#,i5;b,d,#,ws;c,h,l,m,p2L/s,w;!es;>b,u5;al,p;e5o~pa;l,r5;!b;aCn8o6u5;h,lp;b,f,l5;!atac;a7i5;k1Mr5w2;!%,#;b,g;g,?,rd,t;e6f5oor;a#,u#;eb;b35c2Id2De2Bg1Y)a,i1Wk1Ql14m0Xn0Ro@c,p0Kr07sStGuEv7y6z5;ag,eens,is,oo;d,e;aAi8los1o7r5;es5uc;!$44;l,m;d,)5rd;+;c,*,w;c,l5ssi;av,g;a9i8o7sa6u5;bi&,mm0or,%id;p,t,w;n,v;b,%;b(,cAd9g8h,icos7mi#e,.d^0r5#;!emolgn0t]5;cn0;sa;![W;!nMpu;ilpud,ovda;aGiB]A`,pall0r9u5;a7ba,c<,f1oh5;!$5;aw;c,p;ev1oh,un;cil,s;a8cre<,)@Imo~2Ur6u5;gsid,rb;!pr5;_;p,r3A;b,e6h5;crup,p;l4/U;aFiDoCt]c,u6vueon5;am;c,gif,sa9t5;aef,c6]v,pKr5;ot;a5[;rf;em;c2*,p,#;f,h,s5t,w;(;c2d,*,l5#,uqs;f,g;a7i6o5yt;h,r;p,w2;c6*,r5;!cs;se;ac;i7o6u5;~,t;b,hp,rd,t,z;bm0l5m,p;!c5tuo;(,.;a9it,m>8-l7u5yhr;fr5s1;ep;ew;go3;g,l5n,rf;b,f;aPbKcric,dnJffu*,gHiDkAoh,p9t6u5yT;dehNr;s6t5;ab,ob;ihw;aOmas,u0;c6.r5;%,w;iDub;f7ms,p5t;!k5;coI;!o3;gurGn5;at;ah;b7mu6uo5;&;rg,#;ir5ub;cs;cs,h.;a8i6o5;j,ms,r6;b,h,lsYr5;#;c,?,m1ns,r,#5;!im;l,t;=;aGdDn9r5;a6em,u2;!s;b,)5;!sO;a6[la5ulp;);)5r;!<;e6i5od;rb;!h;!k=p,mad,r,#;p,t5;!@+ug;a6i5-;r0Zs,t,vC;*,r5;g5t;!pu;aNiIlp,n9^7u5;do3r5;%;f,v5;id;a9e5;f,i6l5ref1tnDu?K;is;rep5;<;d,l7n6v5;da;if;ab;fi/Ol8ov7~,t6uj,vr5;es;=3on;!.;`,s;!f5l0Cr;!r5;et5_;.;i5o3uc;rb,v;a01eYiXlTnJoHr7uo6wo5;/;lc;a6-5;=,$;c,g1ob9ug7w5;a,$,r5;of;!ef5;as;!eta5;ks;$;n,o5;?;aBeAi9ob,u5;f4o5;p5rg,s,w;!m0;!$;b,m,rg,w;!b,lb,&;b,h,l,m5rb,#;(,m0;-;ei7ie6o5;f,h,m;*;f,y;a,b,k,ov;e5*;co3f,n,%,rb,s,w;~;e7ol5;!nw5pu;od;h,l6r5;ht,%;!p;ap;ad,m7os,r6u5;d,lc,r,s;uc;ob",
  Actor: "true¦!1:#$%&()*+-./<=>?@[]^_`~:st,er,en,on,re,ar,ess,it,nt,ri,te,ss,ti,an,in,le,ce,de,is,or,ch,at;0:7B;1:7G;2:6A;3:7F;4:7O;5:7K;a6Nb62c4Ud4Be41f3Sg3Bh30i2Uj2Qk?2Pl2Km26n1Zo1Sp0Vqu0Tr0JsQtJuHvEw8yo6;gi,ut6;h,ub0;aAe9i8o7r6;e#l0+0;m2rk0;fe,nn0t`,z)d;~h$m2ld0;ge e)n0+0nd$0r.1;et$7i6oyF;ll5Qoli55p,s3Z;>,?a2U;n6s0;c@,d$03;ao^ea`,e9h$api5iktok0o8r6ut1yco&;a6%dseLo43;d0mp,nsc.0Bvel0;ddl0u1G;a0Q`n7%6na4#0;ag0;i3Oo0D;aiXcUeRhPiMki0mu26oJpGquaFtBu7wee6;p0the)t;lt2p$7r6;f0ge&,viv1;h6i-%0I#),v^1;$o,um2;a8ep7r6;>g0eam0;bro2Nc2Ofa2Nmo2Nsi20;ff0/sm2;tt0;ec7ir+,o6;kesp59use;ia5Jt3;l7me6An,rc$e6ul;r,<;di0oi5;n7s6;sy,t0;g0n0;am2eph$d,ow6;girl,m2r2Q;c(tIni_ c+3Fr6;gea4v6;a4+1;hol),i7(%6ulpt1;wr2C;e01&;l1-;aEe9o8u6;l0nn6;$ up,?gE;gue,@ mo]l,of0;a4Zc8fugee,po32se)Qv6;$%d,olu=&6;)y;e6luYru22;p=o3T;bbi,dical,pp0;)t$6e%;back;aYeWhSiRlOoKr8sy`o7u6;nk,pil;logi5;aGeDiBo6;d9f*1g7phet,s6;pe2Kt+u/;%6ramm0;+1y;igy,uc0;e#4Nme m?i0Un[6s3E;!<;a7si6;]4;`0;ct+i39nk0P;dca0Oet,li6pula50rn#);c2I=c6;al scie6i2;-i5;a6umb0;nn0y6;$,ma/,w.ght;lg.m,&e0;a8iloso7otogra7ra6ysi1V;se;ph0;-om,rmaci5;r6<i1T;f_m0s&;i3El,nel3Yr8#1tr6wn;i6&;)Wot;%tal,iah,tn0;ccupa4ffBp8r7ut6;ca5law;ac@,g>iz0ig2Fph2;$3t6;i1Jomet6;.5;ic0sp.ng;aBe9ie[,o7u6;n,rs$3J;b6mad,vi[;@2Vody;i6mes^,phew;[,ghb1;nny,rr3t1X;aEeDiAo7u6y#ic;m8si16;d$3gul,m7n6th0;)Dk;!my;ni7s6;f+,sus,t0;&,#0;`>ic,-1r`a4;gi9k0n8rtyr,t6y1;e,.)6;`;ag0iac;ci2#ra/;a7e2Aieut%a4o6;rd,s0v0;b_0d7ndlo6<,u(a/,wy0ym2;rd;!y;!s28;e8o7u6;ggl0;gg0urna2U;#0;c&,dol,llu3Ummigra4n6; l9[l,fa4habi42nov3s7ve6;-1#ig3;pe0Nt6;a1Fig3ru0M;aw;airFeBi#oAo8u6ygie1K;m>6sb>d;!+a8;bo,#6usekN;age,*;.2;ir,r6;m7o6;!?e;+;d(<0#y2C;aLeIho#Girl26ladi3oCr>d7u6;e5ru;c9daug0Jfa8m7pa6s&;!(4;a,o6;th0;hild;al7d6lf0;!d*;ie,k6/26;eep0;!wr6;+0;^ha,n6;i6tl04;us;mbl0rd%0;aDella,iAo7r6;eela2Ni%d;e,(6#$ pa(4;be),m2r6#0;unn0;>[,gZlmm17n>ci0r6tt0;e6# lady; m)shal,figXm2;rm0th0;c&oEdD@ct.Cm8n7x6;am?0[ll%cy,i@;emy,t(pr%eur,vir&m%ta1J;c8p6;$1loye6;e,r;ee;ci2;+1;mi5;aKeBi8_k,.7u6we02;],t`*;ft0v0;ct3e=7plom~,(6va;ct1;ci2=2;aDc_3f%cC+y,nAput9s7/ctLvel6;op0;[1Ge6ign0;rt0;ee,y;iz6;%;em2;c&,l0;d8nc0(]v7ug6;ht0;il;!dy;a06e04fo,hX+iz%WlToBr9u6;r3#om$6;! (p(s%t~6;ive;e3+6;ic;lJmGnA_d9rp_al,u7w6;boy,_k0;n6.0;ciTt*;?3;fida-Ag(<Ss9t6;e0Kr6;ibut1o6;ll0;tab@,ul1O;!e;edi2m6pos0ra];a0EeQi<i6;&0;@ag8&7um6;ni5;el;ue;e6own;>0r6;ic,k;!s;a9e7i6um;ld;$@6f;ad0;ir7n[6plFract0;ll1;m2wI;@b.6o;ty;dBptAr6shi0;e7pe6;-0;r,t6;ak0;a?;et;aMeLiJlogg0oErBu6;dd0Fild0rgl9s?*6;m2p7w6;om2;$s&;);i7o6;!k0th0;cklay0],gadi0;hemi2oge8y6;!f.e6;nd;ym2;>;cyc6sR;li5;~box0?gs;by,nk0r6;b0&7/6;nd0;!*;c04dWge4nQpLrHsFtAu7y~ull6;ah;-7t6;h1oG;!ie;h8t6;e6_ney;nda4;ie5@6;/;s^00tr&6;aut,om0;`b^8i#o7=s6;>,t;crU;hop;o#9p6;)i6r%=S;=6;&;@;a9[#1im3nou8y6;bo6;dy;nc0;ly5rc6;hi5;mi8v6;%tur0^1;$;ni7r6;al;#r3;~1;_;counBquai->Arob9t6;ivi5_,(6;<;#;~;[;ta4;-",
  "Adj|Noun": "true¦:!1:#$%&()*+-.:re,er,ar,oi,al,ra,ni,oc,tn,ts;(linav,b%a,ci1Bd15e0Hf0Fg*0Dhs0Ck0BlVmRnMoLrHsEt2woll6xelNy0;bbF)0;n&siv,ropme-+;aA$cGhgil,lu9n5#4s0;ap,eb,i0;c%,laicJn0ror01;im0&ss$pmi,#dom,u04;ef;la,pxe;a2e0;bmucPc0dis$,itN-+,uti.n+,vlE;onOselo1;i)v,.N;da;f,uqs;ioegruFria.pu,se0tun,u&nO;cxe,lem0;oh;a$,e2iaf,&0;n0#pus;es;dle,imeKtt(,vlis;obat,rp;a3e2gie#v1&na0;pm+;os;et,kot;cilbupWidem,t;i#t7ott2u0;i0rdmuh;dem,meB;ob;a2e0lews;bQll%0von;ap;cid&#p,edi,i8n5pic*6r2t1udivid0vo;*;nMrY;e0om;bil,n0;eg;im1&ssefo0;rp;#t;c1r0-etop;es,t;iE#0;mmR;c(s,n(b,r2;%,ibbur,ul;ggan,lr0nnuc;ad;ei0lah;hc,rb;ci.Mdurc,gas,lF*ErutDt7v0;%g,i0;sne4t0;a1iguf,uce0;xe;l0n#tla,#poF-es$p0virU;$;ffo;a3$cnCi0urb;le,r0soppo;ov0uov0;af;*drob0ud%gE;us;ai*m,uf;f,)m,tuor;am5ba2i0os;b0nev5;om;irHt0;#vn0s;+;!ef;uj;ehs#taw,iu3log,n0)dna.;obagBuor0;!g0;#dnu;lf,q0;il;hp%g4m3pe,rt2ss(c,t0;c)0s(p;!-a;em;edaca,+;!om0;ed;av",
  "Adj|Past": "true¦:!1:#$%&()*+-./<=>?@[]^_`~:er,ts,oc,rp,re,cs,ro,uo,la,ne,mi,ar,es,ed,ra,xe,ni,el,ol,us,ht,ps;0:4Q;1:3C;2:3W;3:4S;4:45;d8n6t5;=pu,f],nrub,s^,uhs;e5*w,wonk;korb,zoX;e5n+b,oo$(dnu;br4Qc4Gd45ffu4g3Th3Ii2Wk2Ml27m20n1Op1Jr0Ys0KtHvDwCxiByaAz5;a8i5;disb_,-5mo$uc,nag*,*`ua;ice~,rt.c5;!>;d,ma;c2l2;f,m;en0^ley;iec0lov1o6(s5;bo,#;l,m0&5;!/;aSb>1cMeg?t,fiKhgil2iJlem,nEoDpC*Bs8t6u5;as,m;if,o5;nk,~,r;ap,e6i5ujda;l,wt;gg_,r2Ruq0;p/,$3;ecca,oda;n,uq,v2;ahc.,emg7i6+5;)3m;ap,op,&;a5ua;rf;c@,/l,nu,v1;g,l5;pu;e5ir$0;f8j0l7p5r3to&;s5@;#,_;=,gen;fa,[,(p;cHdGeFiDlA/9[8picit9r7$,vit5;l5om;uc;b]ec,egga@,g26%2t.cn%,u1Y;)af,mulli;na;e6f1osi,u5;c-c,g0/s;!r;c5ruf1;aF#ppa,o0Q;h,p0s;!ilo04pu;i5ude;d2lpm%,xot1;aFiuE.cDoBs6u5;!cof,fn%;<?b8e5ip;co&,lb,r5;p5$3;!>,po;me;lc,p5;o&,@;il;rb;b,e5ib;l5rc1t;#,p;aOb1eFiEoDrBu5;c9j1o8s6tca5;funam,rf;a5.,sa;em;l%,vaG;!=;efe5i4;d,&;b,l%,$0vaC;~1t,uq0;dB`Ummah,t6v%5;!#,nu;-,s7t5;a5ulc;b,);ig0u5;lf;i5liweb;snZ;),ef,hs,p#p;a)e,ir4m7^ev2p5?w,yto#e4;<t,i5;r4uqe;<c,u5;p,$;eEi9n7o6ru5;b,t;dnaba,saZ;a5u4;lp,t;a6bmNfe5lpi1Cm(t2oj;d,r;r6$5;!_;!d,t;#),`gn#4k5pmad,ta#`;aew;aAlehwU/Or6u5;ssa;a6of5;>,[;!h5-;!c;e4rf,t;aIbGcyc0eEffab,iCk[rw,l8t6zz5;ad,up;nurgs3t5;=,ob;i6ortn5;%;hc,r5;g,`;a5ob;f,t2;l-?p,v5;];as3muh,+5;rt;=;aDc9iZo6?5;m,p;ms,o5$;c,h,l5;(vo;a6ip,o5;hs,l;p,r5;c,t;b,os;f9l7pucco6r5t;av,d,f,*w;!#p;-r,p5;/,pa;i6si5;tas;ceIdHlFnErDs9t5;<7r6s5;uj,ym;ec;!g;n6sa5;lc;et1;[;ev,*h;g3u;auq,pm5;is;e,om;~;cCs5;aw,i5uR;l8n5r+n;i6r5;at;f,m3;bat5op;se;*6ta5+t;r5w;);aBd9]-,g7n5?hc;<2^oT;>;a5ulp;j,n;]wonk5uj;ca;!c,gSm7n6r+5;)3;am;ad;$;aEeDiug,n8%,r6wo5;rc;a5%0;ug,wa;apFe6ilb,u5;ow;mm%0~6t5;[,@;_;en;f,hs,^;alp0n6(ip,ud5;#,o6;a7ei(p6+no5;&;@;h7l6v5;da;ab;.;#;os6u$3;id;ba",
  Singular: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:re,oc,ra,ni,er,ts,ta,na,am,ht,ir,ro,or,ot,oh,it,ip,ed,ci,ne,od,ac;0:5T;1:52;2:5I;3:3I;4:5C;^5Id4Xe2Rf2Qg2Kh29k26l1Im1En0Zoy oy,pu 0Xr0Ks0Jt03u01vt,wZx( t,y5;aWdVgQlKmJnnIppHrAs6t5;ei%v,ic;p7s5;abme,u5;h,p;>ua,yg;a6o*5;ngis,<bal,v#3H;l8+7t5;i5_muc`,on,u1P;lim,ng1;c,rg;as,grDub~ov;op,up;arg,ub;mut,on$e;-o+,f8i7l5oponom,po+p;a,e5of,ug;b,j;maf,`;dag,(if,nogaH#tt5y-;ub;e*r),g8iffe,&.,#5;l6n5;e,ys;c,la;[,`;egart,ob;r5w; x,%;eiv3Ho5;hs vt,r;_m,r. evi5;rd;cFeEhg/ +muh,_7%) 36s5u+ep;af1Gi5;aw,eh;csAd8i7lat,r6t5ve;n$s1xe;ef0#t4;^ffe$,lc,pic0touq;ic5=,u);ca,&;!a;k%m e(f,v;e6i5;d#v,r)1;l6ps5s2B;a,=p;a1let&;e^d&,#.o,ucu3;aDe5o`;bmun,faw,i6m<f0n5yH;n1wo;calg,da_Yh3l]+2p8r6ss`,t5;!em,n=f;d,%5;b,c;!$5ucco;!>Z;c,ewr2Fl5&mes,w livic;l5pmexe;ec,[#t3o5;c,d su;gel,y5;al;aHeAi9o6rut( xat,ur5w=b hsah; em?,(;@5tn3;^d(p,isop5;(p,s1;su$,*leg;g?*p,iAk9t7v5;a5o;eh,h,r;eleks,ti5;k,m;^2opstuo;la,pas;e5ol tn]u);b,co;a6e5o=,ume.+syr2;lb=p,&m? da,)ys;et,ls d+5;rg;aAebal dr$0l8o6ufd+h,wob5;! #pus;?cs5%c s-)/2;! h1H;~ en5iW;?p;binn3cLdeKeJiHmGnErAt6u5;rcca,t/;eIi6>bus,<p,s]ep,t5;iuqca,ub0;c0p5;~,s?;de.3en7r5um;efe5$;d,r;im,uf;~,es%,/u,ruoj,u5;b/t;ic4m-;n4pus%m,r5;e*m,>ut,ub;d<,m*o,#c;m,p;],i*bbI;c6%m noi)e5;uq;iDurt pmud;cDgu=Asi6t5;a4olc;m6n%5%p,tef;g,v;elb,ri5;ks;.5ob,t;kae5;rb;iwdn5nZ;as;ge,[,&5;ddup,.8k+b,l6n5;eve,&,<m;b5iec;is;!on;eihcsEfo &ps;b/t,dis17gat11[,k$,l0Qm0Kn0Es06tFuqEv6z5;ah;i5#s tfos;ssAt5;a8ce6_c&5om;!s1;j5ps#p;bo,da;go#rp,@iAr1S;im;aHe2inumm$,<t,som;aHiCo8u5;lf,t5;a),i)5;&;d6nyek,y5;ep,$;ce5@5;+;csibe8dd7n5ps0r,s,teppa,us;!ab5>;ru;ul;lp;b0^f@rHgG[o,lDmi)(Tng-,p,r8t5;e6s5;e,oN;ca; tluaf4bet#v8dyhobr3>c6t5;in,sbH;ele,`;~;!&;$o2p6u5;sn$;!met;/f,=rA;ec;ael( sseBi6opr5;up;dar8me9r5;h6n5p#t_;us;gih;ap;rp;~,o5;em8hp7m<h,t5;r5s;]nu;daeh;os;ag o]iv,i8o5;h,s5;e(5ruof;.;l,t5;#vo;ahw,b6pma5;xe;a7i5;cuOdn5;-;ll9t5;e6nr5;ut;g5m@;ev;ys;l9n6<hs,t5;$;av6ecr5;ep;da;ov;nw5pu;`;rt;eFiEluHn8r5;a5ow;c tide5ug yt/ucM;rc;e5uo% yI;div1g7if,kc6piNtno5;rf;ab;el;id;leye,maryp,pil,rg;b7p6*&d<$5;nu;om;aAh*4#6t5;?;t6v5;/;aw;];es;dK.e,lHmGnEpoDrBt5;!c9$8si5*;#tca%2*5;);hc;%n;at;b5>ehr;af;ib,t;c[,i5ut;lc;!][e;bup0$,r5;ag;(;em",
  "Person|Noun": "true¦:a0Cbreh,d0Ae02ffilc,gZhtiaf,jd,kXlSmRnKoJrFsDtBxAy0;a8bur,d6ks,l4nn3oj,s2t0ug;i0tik;nirt,raM;iHtap;af,ep,os;il,lo0;d,h;d0naQolem;ap,e;j,r;am,er;a0cidenOeloiv,ra;m,n;dle8kn4rebmaBt0unev;am,tW;e0ime;k1mmus,t0;nuh,top;ab;b,derfTel,lf;a3i2n1ref,w0;ad;if;bGhc;e1itsir0v;hc;d,j;ac,ron;atsyrc,e3iag,l1op,rae0;!p;ah,i0;b,g,h;wej,zah;c9oo0;rb;n1r0;eb;aw,ik;d6g5i3n2s1v0;e,ilo;or;al,eg,ims3;loj,x0;id;ap;aj;eer,or,r0ub;aw;jed,l1m0yam;la;o0ue;iv",
  "Actor|Verb": "true¦:dren,eDfoog,hcaCkBloof,mooFn9pm8r3ss2t0yll6;c0iurcer,nerap,olip,pircsnBsoh,uocs;etihcra,idda;ent5ob;e0otcod,ueffu6;e2h0;ct0su;ub;nigne,tnulov;iw;am,oipm0;ahc;eeg,o0;oc;diug,gduj,mim,ta0;iliffa,uda0;rg",
  MaleName: "true¦!1:#$%&()*+-./<=>?@[]^_`~:an,ri,en,on,el,er,ar,ha,in,al,ie,is,nd,st,as,or,us,es,ne,lo,to,il;0:H6;1:FZ;2:DS;3:GQ;4:CZ;5:FV;6:GM;7:FP;8:GW;9:ET;A:C2;B:GD;aF8bE1cCQdBMeASfA1g8Yh88i7Uj6Sk6Bl5Mm48n3So3Ip33qu31r26s1Et0Ru0Ov0CwTxSyHzC;aC@0;cChid,ka$a,nAT;!hDkC;!*y;!*7C)y;aJevg%BSoEuC;%,rFVsCuma,v.;if,uf;nDsef,[C;ouf,sef;aCg;s,tC;#,h0;hli,nCrosE1ss09;<,nC;!ick;avi2ho5;aPeNiDoCyatt;jc/ch,lfg#g,odrFutR;lFnC;f8TsC;lCt1;ow;bGey,frEh(m,lC;*d,iCy;am,e,s;ed8iC;d,ed;eAur;i,=(l,rn2sC;!l9t1;lDyC;l1^;lDtC;!);ace,y;aK)nDAiFladDoC;jtech,_dymyr;!iC;mir,sDB;cF+0kt@,nceDrg~,vC;a0ek;!nC;t,zo;!e4St@;lCnce,s~y;!%tC;-9J;ghur,lCm70nax,$,sm0;$Cyss];ch,k;aWeRhNiLoGrEuDyC;!l2r&e,s1;n6rki;av<,eC<t0oy,um0;ntCRv@,y;bFdAWmCny;!?DmCoh*u;?o,/,y;!z;i?,y;mCt4;!my,othy;adEeoDiago,omC;!?;!d@91;!de4;dFrC;%ce,rC;#ce,eCy;ll,nce;!dy;dgh,+,iCnn2req,tsuki;chi,ka;aYcotWeThPiM_bod0oKp%c2tEurDv%AEyCzym1;ed,lve>2;aj,]h;#FeDuC;!aA;f#17phEQvCwaA;e77/;!<laCl9;v,w;_m1rBuC;leym#e,ta;dDgmu=,lCm1yab&ga;?,vio;!dh*t+,n9;aEeC_mo;lCrm0;d1t1;hid,^,qu1Jun,wn,y^;aDba>iEDkou,lim,pp,rgCth,ymour;e1Dio;m4n;!tC;!/,y;eed,lFmEnCqib,`shi,ul;dCjay,t-o;eep,ro;!iATk(o,mC4u5;!ik,vat@e;aZeUhett,iRoGuDyC;#,ou;b99dDf4peAssC;!(EG;ol00y;#,bLcco,dJ(,geIh0lHmGnEry,sDyC;!ce;a$o,coe,s;!aCnBU;ld,n;#,eo;a7Ef;lio,r;e3Eg2n9olfo,$C;go;bBNeDH;cCl9;*do,c86h54kCo;!ey,/,y;cFece,gDid,ubByCza;#sh,n06;g/,iC;n.d,s;ep;chid,fa5hH-2j]h,lGmF=EoHp+5sDul,wi$,yC;#,m&d;+d,m4;.DSolph;iro,&;f,ph;ul;e9C-C;cy,t1;aOeLh~JiFrCyoG;aDeC;m,>1;k?h,vit;eDoC;tr;rre,tC;),ro;!ipClip;!p6U;dro,rcy,tC;*,e9JrC;!o7;b_,draig,o_,sc.,t$62ulCv8I;!/,o7;ctavio,i2lImH=rej,rGsDtCum6wB;<,`;aDc6k6m0vCw.d;.do;ma;i,vR;*,);aDeks#dr,ivC;),i2;f,v;aNeLguyBiFoCuka;aD(,j4l0ma0rC;beAm0;h,m;cF(s,g5i_,kDlC;],s;!au,h~,l?,olaC;!i,y;hCkCol?;ol?;.,d,~,ls1vC;~le;hom,tC;e,hC;#Cy;!a5i5;aYeViLoGuDyC;l],r1;+mDrad,>aC;fa,p+;ed,mG;dibo,e,+mE<],ntD$tz,sC[sa;],he;e,y;ad,ed,mC;ad,ed;cGgu5+i,kFlEnDtchC;!(l;a`,ik;ho[e,o7t1;a)e,eC3+~,olaj;ah,hDkC;!ey,y;aDeC;.,l;(,l;hDlv3rC;le,$ll,v4T;di,met;ay0c00gn4hWjd,ksim,lTmadZnSrKsXtDu$c7VxC;im~BKw(l;eHhEi?,tC[,y?;!eo,hCia7;ew,i?;eDiC;?,eu,s;[,w;j,o;cHiGkFlEqu<,s+ll,tCv3;iCy;!m,n;-,&;(,o7[;#o,o7[;!(C-,o7[;!l8o;fred,<h,ny,u5;achDcoCik;lm;ai,y;amDdi,]h,mC;oud;adCmad;ou;aulC/j;ay;aWeOiM_yd,oJuDyC;le,=1;cFdEiDkCth2uk;a7e;gi,s,z;ovic,vig,wig;!?,iC;#o,%;g0nn/,r%DuCvro,w(l;!iS;!zo;am,n4oC;n5r;a9Yevi,l#d,nHoF>2t+EvC;eCi;nte;bo;nCpold;!a82(,id;!nC;aAy;mE=1rDsz_,ur%Cwr6K;ce,t;ry,s;*,beA&t;aOeI+lHiFla4&rad,rDu5SylC;e,s;<tCzysz`f;i0oph2;)0ngsl9p,rC;~A9k,ol_s;ed,id;%0iGnDrmCv4Z;it;!dDnCt1;eth,y;$ck;r,th;cp2j4mEnata,rDsp6them,uC;$;im,l;.,~;a03eXiVoFuC;#,lC>3;%,iC;#,%,o,[;aQeOhKkub?,nIrGsDzC;ef;eDhCiah,ue;!ua;!f,ph;dCge;i,&;!aCny;h,s,th6J;#DnC;!ath6H/,n72;!nC;!];!l,sCy;ph;o,qu3;#,mC;!i,m6V;d,ffFns,rCs4;.d,emDma-e,oCry;me,nimo;iah,y;!)y,rC;ey,y;cKdBkImHrEsDvi2yC;dBs1;&,p2;ed,oDrCv<;ett,od;d,s61;.,]5W<1;a,e,oCub;b,v;ob,qu];aTbNchiMgLke53lija,nuK&ut,rIsEtCv0;ai,suC;ki;aD+0iah,maCsac;(,~;ac,iaC;h,s;a,v-Cw3;!g;k,nnguaq;nacio,@;ka;ai,rahC;im;aReLoIuCyd6;beAgGmFsC;eyDsC;a3e3;-,n;b)`;h,o;m2raDsse3wC;*d,/;c49tio;ath,ct@,iGnDrC;beAm#08;d$k,rC;iCy2N;!k,que;n0Tt@;bKlJmza,nIo,rEsDyC;a`,dB;#,s0;lEold,r2IuCv9;hi`,ki,tC;a,o;#,ey;k,s;!im;ib;a08e00iUl%ToQrMuCy@gy;iHnFsC;!taC;f,vC;!e,o;n6tC;),h2;do,lC;h)DlC;auC)Q;me;aEegCov2;!g,@C;!io,y;dy,+m;dfr9nz.o,rDttfC;$ed;#,d47;!n;acoGlEno,oC[eppe;rgiCv#ni;!o,s;be6I],lC;];mo;oFrC;aDh*d,rCt;it,y;ld,rd8;ffErgC;!e7iCy;!os;!r9;bElBrCv3;eCl#d,r4Hth,y;th;e,rC;e.,i(C;!i4;aXeSiQlO@re>,rCyod@;aHedFiC;edDtC;s,z;$ch;!d42e$11$C;ck,k;nCs2;cEkC;/,lC;-,yn;]L<C;!co,zek;etch2oC;$0yd;d5lC&n;ip;de$FliEng,rC;d-aCg4n#do;=8;pe,x;co;bCdi,hd;iE$C;ce,zC;io;#,%,o;b%ez2dZfrYit0lTmMnJo3rF>eb0th0ug%EvCymBzra;#,eCg%y;ns,rett;!e;gi,iDnCrol,v3w3;e>8/,>;cCk;!h,k;och,$Czo;co,qC;ue;aH)GiDmC;aGett;lCrh0;!iC;#o,o,s;s1y;nu5;beAd1iEliDm2t1viCwood;n,s;ot28s;!?,jah,ot,sC;+;a3%;!dGg6mFoDua2QwC;a2P-;*C;do;oZuZ;/;a04eTiOmitrNoFrag0uEwDylC;#,l0;ay^,ight;#e,dl9nc0>3;m-FnD$0ugCvydGyle;!lF;!.d,nCov0;(l,/,y;go,iDykC;?;cCk;!k;i,y;*muFetDll1mit$7^C&,rk;sh;),m6$C;ch;id;#dLepak,j0lbeAmet$4nI&,rGsEvDwCxt2;ay^,ey;%,-;+wn,moC;=;ek,$C;ck;<,nC;<,y;rt;re;#,le,mKnIrEvC;e,iC;!d;%,iEn(l,rCyl;eC-,yl;l45n;n,o,[;!iCny;(,_;iC&;#,%,&;a0Fe0Ch03i*0lRoJrFuDyrC;~,[;rtC;!<;aE<tC;iaCob.;no;ig;dy,lInErC;ey,n(iCy;s,[;nE@,rD>aC;nt3;ad;@;by,e,-,l3t1;aHeEiCyde;fCnt,ve;f@d,t1;m%Dt4;[;s,t;rFuDyC;!t1;dCs;e,io;%C;ce;aHeG$sC;!`C;phCs;!eC;!r;>2t;d,rCs;b5leC;s,y;cDdrCs6;ic;~;lHmFrC;ey,lDroCy;ll;!o7t1;)1iC;_;!eb,v3;a09eZiVj@n,laUoSrEuCyr1;ddy,rtK>2;);aKeFiEuDyC;#,ce,&;ce,no;#,ce;nDtC;!t;dDtC;!&;#,&;dFnC;dD<C;lav;%,&;!foOl9y;bby,gd0rCyd;<;-e,ke;bElDshC;.;.,lL;ek;nIrCshoi;at,nEtC;!raC;m,=;aD+C/;rd;rd8;!iDjam3nCs1;/,y;`;kaMlazs,nHrC;n9rDtC;!ho_mew;eCy;tt;ey;dCeD;*,iC;le;*1Nb1Dd16f&so,gu>3hm12i0Zj#i,l0Bm07nTputsiSrGsaFugu>EveDyCziz;a0kh0;ry;o,[;hi;aMchiKiJjun,mHnE&,tCy0;em,hC/,ur8;ur;aDoC;!ld;ud,v;aC-;#,=8;!(,ki;baCe;ld;ta;aq;aMdHg(8tCw6;hoFoC;iDnC;!i8y;^;ny;)7rCy;eDzC;ej;!?,i,j,s,w;!s;s,`lC;iCy;!y;*,iEmaCos;nu5r;(;^,r,t;aVbSdBeJfHiGl01&Fph&sEt1vC;aP-;&;e,o;so,zo;!sR;!&ZrC;ed;c,jaHksFssaHxC;!#dC;),rC;e,os,u;#dCei;*,),r;=C;ro;%;eDrecC;ht;rt8;dd3-,n,sC;taC;ir;ni;dDm6;*;#,%;ad,eC;d,t;-;so;aGi,olErDvC;ik;i#8;f8ph;!o;mCn;!a;dGeFraDuC;!bakr,lfazl;hCm;am;!l;.lF(,oulaye,ulC;!lDrahm0;#;ah,o;ah;av,&",
  Uncountable: "true¦!1:#$%&()*+-./<=>?@[]^_`~:er,te,ic,en,ar,th,se,is,ne,ur,ce,or,in,re,ta,ti,na,le,us,ss,an,li;0:2F;1:34;a2Ub2Lc29d22e1Rf1Ng1Eh16i11j0Yk0Wl0Rm0Hn0Do0Cp03rZsJt7.`^,v5w2you guys;(m9h+ky,i3oo2;d,l;ld~fe,-;ap<,#[cul(,i2;-g(,ol1P?e;eChAi9o7r3un2yr`ny;a,gs$n;aff%,ea1Lo3ue n<2;);ops,u2;b]shoot2Ps#s,t;nAo)pas$,wn2;foFsfoF;me off,n;#2und#;e,mod2T;a,nn+;aEcDeChBiAki9o8p7t5u2weeps?k0;g(,n2shi;l2shi-;ight;a@07e2;am,el;a/2Jeci0;ap,cc#,me)2B;n,ttl0;lk;eep,=gl0<ts;lf,[$,ri0;&#y,+s<s;d0Vfe1l3nd,t2;+h,.n;mon,t;abi0e3%2;e,kets;c2=s,laxa10*(ch;ogni0Z>a0Z;a8e7hys6luto,o4>2ut1;amb],m+0s2$n*;&*,s0K;l2rk;i27l&,yG; ed,%s;a/,trol;nt2@0L;i0s;bs$tr%s,v#crowd1Pxyg&;a4e3owada2u$lla;ys;ptu-,ws;il po~Y@o[l *c.i1;a9e7o4u2;m2s%;ps;n2o*;ey,o2;gamy;a2cha0Dl`choly,rch`di*,?ll.gy;sl0t;chi-2g%,j1Grs,)ema1P; ](n1Bry;aught#,e5i4ogi3u2;ck,g11;c,s1L;/,ghtn17ngu+1Kt#atVv#;a)#,+U_;(a$,=d#g(tOn2;%k#s,ow]dge;e2upit#;a2llyfiFwelry;ns;/,gn<5mp4n2;f<maZt#2;-t,s?$;a@R<t2rov;`/;a6e5+t<y,o2ung#;ckey,mew<k,-3o2rs#adi7spi?~1u* (>st;ky;s1y;adqu($W>;ir,~but,ppiGs2;hi2$;sh;&e7l5o4r2um,ym[s10;a2eY;niT_;lf,>;ut2y/0E;&; 2t%s;edit0Gpo2;ol;aM%Elo.,o3.nit2;.e;od,rgive2.iZwl;-_;(Bcono0KducaA]ctr8n6quip7)%s,v#y5x2;+t3p#2;@*;&/;body,o-,)06;joy2t#?=2;m&t;%i1o2;n%s;@R;n=gs,);emi*,i5o3raugh2y[s1;ts;pe,ugh,wns?i2;rs;abet0/,s2;honY>pu2;$;aCelciBh9iv%s,l7o2.r&cy;al,ld w5mm&?4n2ral,ttH^coA;f^iGt 2;ed;ry;(;a_%s,o)0;es;aos,e2;eLwJ;^;d,rN;a7i5lood,owlG>ad4u2;ntFtt2;#;!);l~(Is2;on;g2_;ga2;ge;cJdviI#oFirEmAn5ppeal co.t,r3spi2)]K;r=;i)met2s&2;%;i5y2;o3)2;=g;-;*;&4n2;es1;ty;ds;craft;bi7d2[u6;y[2;mi5;/;id,o^2;@2;cs",
  Infinitive: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:er,ni,ed,rep,ts,oc,uq,xe,mi,rt,la,ne,lp,ar,ra,me,il,ps,or,ae,na,ir;0:AI;1:AP;2:9K;3:9V;4:9N;5:A0;6:AR;7:9B;8:AG;9:9D;A:8E;B:AS;C:AJ;D:AB;E:AQ;bB0ciAYdA8e53f4Zg4Vh47k3Ul3Gm36n2Co2Ap23r1Gs17tYwSxRyF;aNdob@,eMfKlInHoGpucco6RrF;av,c3ub;j4=3n`;ap64%;#,pF;itlum,m96pa;eFsitas;d,*[;bo,vn2;lG.Fs,ws;eb,rop;],s;e=&,i9Y;>dhtiw,eJoF;dHl/Gm,nk,rFs,(C;g9Orob;!ws;ahs8L<;hcse,n0rBs;a63c0Ee0Cfi0Bi06l05nXoWpUrNsGuF;cr9Z^;eJiG)9uF;bm2jE.4;l4oh,sG+F;!);b6e96n8M&;f7gFlom,tta,v2V;g6$;aJeHoFuh;ba,hApF(1;%,-,rup,s2E;ssa,vF+;a,b6#,id,$;pFwht; ekat,%,-;aEec9lucs,@t,oEurFyrc17;e,rWs1;l/,ob0r;aLeHiopG^67uF;ad,omr6;$p,pa;l0mHs#GvF;e5mucric,$;!p0;gua,ref;usrup,w;aAu51;awa,bHc[os,de,efDfo.0mGo=A],sF*,+;iv0ybab;b6da,[3o;ahFih7T;$,);=u,s;ba,#g,gDmmu=,rprF;et7;aKeIiHuF;dFr1Z;ba,%;de5p3r5L;lFpA;e,f0l2;d0#,<,rFs1J;et7f0tF;ta;sGuF;cof0$m;aKeFucs1;fIrpHsF;bo,sF;a,op;-,p6;n2o5;pr6?h;_ppa,eGoliat,ucF;co,n2;bmXdSfQgOhMpKtH*n2vFwop@;es,[3)F;#,nu,s1;ac,/f,<,sGtaF;hs,lf;e*es,i$mElob;maFso5;h,p,t;pic3tF;ag,iw,ob;gaBnF;ad4[;e5fF;id,us;iIliwCnF;aGeFih,ual;g4r;*s,w;^b@,sn2;em0uF;c4n7G;aKeewJi*e,mav0oHrihc,uF;#,oF;c0rg0;hc,levF;%,<;!s;#,lr69ndik;d8gF;eDr7N;_07eWgiViP@4NoNrGuhs,wF;a],^d;aIeHoEuF;oFtr63;jEm;cs1t7vog;eGwF;!eD;!l;d`ba,isFkc0mm6s~p-;iv4simm4M;aFgCoj;=Am0.HtF;bo,nFta;iam,);<,sF;#,n2;/,s4X;dN#ac,fMhKkrJpIsHtFv[;a#ht,eews,hgieh,rohs,sF;af;row,sel;e3~,mFpah,?hs;ad;guot,tg<F;l,rB;a3fiB;a^b,dFiw;as;lg,m3;aNees,iKlIo(uc9rF;as1i3HofF;%,n5I&,sF;`.;ab@,ehwreF;d8vo;aFws;lcFm;#,o5s1+;ls,^;_QeNiJlHoFunR;rFtA;<,tap;aFi6X^4;(7;aHev8fluf,oG&-,(F;id,$;],rb@;r3ssa,truc,ve5;enk,pGuf0vF;>8#,~N;#,m2+;cn2nF(;`;_QcNeMluLnIrF;aFi,ul;bFm?e;%,@;aG~Fub3;hs;ht;ac;es;ajih,iGoF;l8(0;ffa.,-m;ns,rw;cVsGtF;_*C?e8;aS#f0iF;bruf0lOnLrJuFv>;gnGqF;$l0s;al,itF;s1+;eFuon;hc,p,vop-;av,e=0im1otGrFup;at,uf;sa;bGoFp12;ba,m3;a(e,up;el8*;aH~4<GtF;aRe;.4*;eHoGtF;%,ta;p,rc4;rp,t;eb,id,$GuF;b3=8;lFrw,(;c,f;e~b3fGlug4ooF;];iFub0;ns;c3Yd3He3Dg2Xht2Ui2Tk2Pl21m1Zn1Vr1Hs0Pt04uZvIwo,zF;aGiF;/0ng29sahp@;ma,rg;aTeiRiNloJoHrF;aBesF;bo,n2;m0rpF;!-,pa,s1;sHvF;eF$;!d,r;!ba,s1;aw,ecHgDl0rGvF;#,r6;%,ht,?,(;e3Rn2&;h9leF.0;b,r;ew,hCp,rF;c,g4;b-,gH/vr4A$Mrc9sF;<,rF;up;n>F?;ah;aMepm2iKoIuF;b~GllFtitW;op;tn2;mo5nF*;%,n2;cFdepA;!$;ciQdKeJiti7l0mFpicitS&o,u/ve,vit9;ag/ma,iGotF;ua;c3lF`;b6c9;m&,rc;iGnu7omF;m)9;cuTlG-t7*F;[;av,oF;sn2;d7xot7;a02iYnWoPpaOrKuHy/F;`,rF;ap;c9fn29ma,oFr21;pF?;se;aHeGod4ubF;-0s1;m-,]1;eh0;le;lcKnga1oJpF;atxuj,mHo5pFs1+;o,usF;!e5;i,)3;hc;eD<,s1;_lc,eF;dn2]1;>G/0?F;!mm6;dnFpJ;uf;eGrF;e,hp0;c,=s1pFt;pa;alc3eveRiLoJuF;co5d4giHjn1JsGtcurF;(0;nKsa;fn2;=Fngi;%,+;fkcab,pHt0*F;ca,#,nF;e,i;sF+;a,nF;aTi,);r,s&;evn2iGoF;dn2;d,fe1Ohs,mFpo;aAret%e5;)CuF;hAsn2;a01bWcVd$wd,fTgPiNkcMpHtF;`ms1?Bs#w,tF;>,[C;maIpGuF;)3;aF~c,ot;rg;.;at;cnFpm2ugC;)0;gGnF;>Bim;ig,uF;j,ms;fFiB;ab;ric4yc0;a06mF;eGuF;rc,t;.,sF;#,sa;hApU;aH[,ovFup;eF$,o5;!r;rb,sD;t8v;aGoF;os;b,#b;aRdPelOluNnJrF;al4eFof;mGvF;id,n2;b6e;>?,evaHipGupA;+;-;cs;d7v1;/;eFols1;lwonk9rd;g4nGru)Fsiv4;<,s1;am;lf,rHsF;eDrF;evo;c3ga;aRiMoLuF;lG.F+;$,o5;cGe,lF;a,);e5nF+;i,);c3rr2;bIcHfn2lGsFvo5;b6#;l2s;%,$2;!a;usGvF;$,rG;rFs1;ep;aTiRnLrJseHudF;#,o.7;$;i*9/2;ca;e2ofnF;e,i0;aJemm2iHuonF;eF`,o5;d,r;m,vn2;);h4$f0;ff6oj0t4;<;fJ=HpGrbF;@;tuo;#,siF;d,m;%,rus0;a01eWiUlRnLo5rGu>f3;%;aGoF;ffa;bmFcs1;ob;rp;aIeHoFuoG;csF]0;ba;~fCl,];bs1(rF;%8;eGohF;eb,pu;iw;bDova,r;rof;dnuof8eFw;cGf(_F;rb;c6+;nu;ehCol0;#;eb;l^f,mF;im;aBmucc6rF;osEuF;(1;id;da;us;(",
  Person: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:ni,na,ar,re,el,ir,ra,or, n,ad,li,w ,no,la,lo,en,er,al,hs,am, a,ht;a27c25d1Oe10f0Xg0Whg0Ui0Sk0Pl0Mm0Ln00oSpp)t,rMsFtCuBvok*m,y1z0; yPe#,$rf;_`se&~,b8dd. ffup,e3l1r&0sk$b;b (>h,p;l0uj .$r5;@,i[,ut;l/[,n2r1s0;?<>#drQs)rom;f#<h%po,h6;m+ tt0sid t>w;im;om,s+c gn8;hlu~c,l,oleg$`y_,rh@ >l*hawE;d$rbm[,e=m,ibizx,?b #asu,$yrb ebok,*0se<ey$k,tahb;ehfeeb #atpJgob y[h0wets d+;pmuh;a5doo<&git,e1in$ig,k$b %yt,m.a y.s@dew,$Ttaek,u0;]c`1JicufnYm.%tson;demihc*,m2ta0vy;g ll0rcos;ib;aj-+b(,?h kcol&^;gIi/,n,t=hacop;a/p,e1o0*ts og#r,uka^ caput;~,lyat;cuahc,dav ~*d,hctuk-ot^a,ltih,m>p2p0;ip,p) e~ kc0;aj;!-osr5;d>6h5i?Mk~+,l/m4n2t0y @;a0tuhb rizaneb;lp,vol im9;_+ y%,icap0Go0; Fb;ac;#d>n+,<rotcod;n+,v);aDeAi6o0;(opan,ops&~i<ese[,s3t0;g#^a<lezn1l0#lc,sag;.,ih s)ap;ed;_,i0Lr0s$hoj tt(*cs,ug&f;ac,effej;as2lr5pohc0wdoT;! ci&de0;rf;suh m.das,uh;aiss1ik?t rrj,= 0rrB;okoy;em;goh kl5m1n0vy;oc; 1&0w@;d1pus;eh,n+i,&d0;ips;uh;%flXe#Kutat;e1itrZl[&f l/w,ohr0uapur;aw;ikeze,seid-A;c1e0fj;potaz (iF*bum;eb,oC;duc dik,ff%,^akat,juy,m0n$y,*h`tFss+ o#tn(2;aws,ur;og-0uabmil ^ur;av;(o,god po8iwdT#lw+ kj;fo#$mhc%,?0uoeb]`iC;o<ai#gr0<kcid;iv;cKdH(,iFk%d,lCnAop,r6ssag] /&5t1yt0;og;ih<w2n0;.,o0;rb;ons;me;aepseka2eil1iat?v,om(kc0;_;om;^;%c s(in,giv] l)va,opac0; >;a1ep,totsi0;*;b $its)Wg#thgin ecn[olf;ffe,ss]es (iMtt0;@;l1o0;ow;ih;a1=y0;eb;&bil,tsue;abnFe)fgeFiD?9n4ooh #b3rof 0;=si1yrn0;eh;rrB;+;a0omm9;l0r-ya;abm1&~us &fe0;ik;it;gi1h#0;[;tn0;as;^6m0;ah;is;iveso/m $dobols,md-0;ur;fi>hk zCgag yd],^Bma8n3ro,s0yne,zr;(a<hc1i0;%;(;ayt3$h2od%_ oge1y0;hc;id;);at;bo kc%1l i]0;.;ab;ek;iw",
  Adjective: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:ni,re,ra,ne,et,er,no,os,ts,ps,el,or,la,ae,il,ro,on,ar,se,dn,na,lo;0:AQ;1:A1;2:9F;3:BM;4:9W;5:BJ;6:BH;7:89;8:7K;9:B3;A:AN;aBSbBQcB6d8Ee5Df58g4Sh4Li4Kk4Il3Lm3Kn32o2Yp2Tr2Gs2Ct0Dutis 1w0Cxuaf,yB;a0Ab%en,d08lYnXoc,peeWrFsDtCweOzB;oow,t#N;f]c,ippu,liug,#op,s(;a)g,_ah,(uc,kl8tBwoR;`,%;aKeHiah,oC.,rB;em,+;sEtB;a_5cCiBlus4uta7;bih1dua;afsitas,id]tn2;ivBElupm2&s;eCif,p8BtBwolf;aw,tij;hc;_GeFit$t,mEoh,rBs^cen;(?,oCtB;ib%,n2;*h,pm(;i3o-N;rd;eg/,oces;ls,rc;am,r31;d#k,(al,ht*m,iad,kJlirf,mees,nHrCthgiBur0;n,s0;aEeCobhgien,uB;oh,s;dBt%uq;le,@;ey,~hcs;amow,oegdumrB;uc;eew,%.;dum,ee.,lB`h;eiw0om;dy$ve,ko,wr9X;en _]b,oleb;>b18c13e12fih^k5hg0Zi0Wluciff9nPoom,pNrKsFuBxen;oBpak; B-,v4;dBgnur7;ekcahw,l+;aDeC?upop,#aga,omBub<;!$ttu;dom,*h,wht1W;eBfd>7;!ht1Urba;aw=7eB;#,p,voB;!c;a,eBirc^d*n,urba;da,#;aZeDiojC<f B;#,pu;n2s9;b,cT_RgOiLnI.0%pHsba,uCvB;l+1$f;lfEqBrgn2;eBole;rf62sB;b6n2;!fa;pa,sn]t;am$p,iB;mBt$p;e,mi,o3;ciffCdeB;bo,pxe;e,us fles;lud1#r7oc,rB;eBu;me,v9;epedBo.4;!#,$t1;),^B;iuqca,@uB;lf;cR_uQgOhc&NiMlLmKnJpm],rGtDvBzing2;/)B$sbo;!ri;culAluxe,r3KsB;iBn2;d,sA;biv,eCgaB[gi,$ba,tic=cA;lf,rf,v;buxe,~t;imod,+A;ada,@d;ahc*n,igiv;debo,f4;rt;av]txe,eB<%;le;ba,dA;av,ifingis53;c?Bf<p*n;li,pB;mi,xe;iBu<wr8D;ewBnr8Cr=,tpu;$5Yt6N;)31iv+,l%cs,m0;aEeC?)4#B;cc6-9;f$pmi,jba,.mucric,rB;e,id1r34;r3It1xe;ffo,pu;>sr83d%wkcab,iDpeek r8uB;gob,o$gnB;ad;$&g i6t]g;aMeFiaf0oB;iCj5#m,odB;#,tuo;nuj,rB;ef1p;bm+,d0ehs,g>GhtFmr8n1pDss/,tCvoB;!cr7M;awr7Lsi4Buo;<p0Xpu,uB;d 8Bs;egot,o;!m;/c l3M?imaf,pb6;eeEotDu B;dBt&p;ef,%h; pit,s*n;d #ks,lR;hCrtiv 1tcaf B;ed,+pi; gnBc5;ug;aPeJgiIiGoFrCwoB;d edispu,nk0rg1;eBobbu7;dom,htB-ew;@n,u+; to.,t`w;aBtu=fhgih,w #w;m,t$c;)8&b;dFesEhDko.0rrCtt<,vB;]c,e0;ab;sa;)of0nu;~g,oow;bruCi=0Gpda4sit%pBt?op<tem;!ib;!b6;a)-#5id,$t0Wuti#f# da;aRivQlOoohcs62ufB;eHitu>b,#aGpleh,tB;buod,eEhgBsiw;iCuB;oht;l4r;gr8rf;g,p;caFg&v,maE%c,su,tB;aCsaB;t,w;h,rg;hs;ep,rg;aBi7;!r6F;ic;bolg,e$hte,gOht/,iH#f,$t?,sGuEvCyB;<;an,iB;hcKr;qe,su,tB;ca;$vi0sE;cEnDtB;i1&ulf1%pB;!mi;ol2;],ifBurc;e&b,itB;%;/16uB;jn2rf;ciBo,sirb;$v5s32;bajnup,#m,@irp a;ct[ pot,guo&,siEtB;>nCoB@n,u+;mm5;eb,r5K;bb[s,fles,lBm>uqs,tuol;lBo8y7;eh;#Bums;cO_LhKk@w1DlImHogG$bmul,tFwBylr5Fziteppa; tCoB;lbd#m,nk;fBhgir;/;aisuan,ce.4G&l48od,sixee3;)8*,ys>;oceb0ussa0;>ppa0lB;appa,es-eb;ca) %f,tacs;a-CeB;c^Nnu,pmi;g*l;a&m,#v*c0;fo DooB;=,rpB;_u+,$htaC;llB%f;ew;cafd~b,d23ew,ga20h1Zid1k1Wl1Am15n0Wr0Ps0DtJuGvCzB;alba,*rb;a3JiBoba;cB=,ss)gga,tc]tta;$2uB;_2;dCqiB;nu,t`;!nu,r4U;aMeJiEuB;ca,l+C< &,tB;i-4sa;ba,);d*cAlE#fDrtCsiuqBtep,us &;xe;!n2;!ed18#;opmi;lCrB;cs9;+bo,pmG;bQc?4d ot pu,iPmiMnGrBuqeda13vi3;a.9eCi,opr2uB;cca11s&mm2;disnC&g4pBt?L;m(,s4;oc1;iE#,oiB$t=,utr8;ssapCtB;ceffa,@po3;!m2;d@Bm$ted1;bus1#;tBxo3;ig/Blu;!li;demLrp<ppa0O;/B<pA;ec;ebo,iJ=f,&Hotam2rEuB;fo3rB;-B;ba;a.,evB;da,id,rB;ep;mBt1;mi;cCwkcolcB;!$tnu2;e3n2;aGbac5coidem,eFit&,oD%zib,uB;m4tamB;e3mi;cBm [;d%h;c01m,-ua;b,wa;aIeGiDoCuB;mmiotua,yacip; * e*,d,=;lB#mP-i3;ak=,ffo,lB*,ucs5;a-yrc;csbo,rB;es;fo3muh,#,s1;as,)p6iB<hco*m;lb6tB; t0YgBir5;ib,nB;ol;aTbMgLiCoUpB;i1Mma;cIgaHhwF$7tBv;aCrBsoh;ef;~v,srB;ev;htrB-$;ow;!rf;od;#s;aBul+C;!bo3eeDtCu=vB;!#;[;rCs)8;of;ga;csCs/oB;hw;pu;aV?B;a,hsuB;rb;cuag,t?b;&C$B;d0va;(;am FiB%g t`va,un;fDsB;eb,#,tB;uo; anDanD;emB;oh;ob;>1Ye01iR~QnLoJ%B;_a-b6eh0obGug fOwB;kE@fB; tBtB;hgi]7;-;wa; Ba,*,r1U;*;hsBog;p?s;ahCiBoyYut<o;hXlb;fC$B;d0vo;fo;c eci,s0t0;aHbFcalp,dEoCprBug`l;ot;`Btamuehr,v4;%p;&l.,r+;],rB;om;lp,pCrB;fa;e3nu;c14d10g0Xh0Uirr0Wk0Sl0Lma0Kn0Hppat0r0Cs04tJudb6vHwEyolpme0zB;aCiB;ngocZ@htua0sr11;rc;ollCylwB;en;ah;l+UolB$sU;eb;aOce0AecafiMiJnGpurrF%C^BupY;rEt0;ehtBhc0;hgB;?;(Z;aCeB;dec)p0=t,mucod0;r%w0w0;eBri.,uqJvV;cn2;oc;tlB;um;ba0ci-ihp+,g?GlDrutasnuylCuqitB;`;op;eCugB;)0;b,r0;bo;>GiEoCpBu0;al;lcBppo0;sid0;cmucric0v$pB;us0;c4s9;ed;]f1cDomaCusB;#0;&;as;#;ialCoihsafBw[A; d~;pxe0;f,n0;bV/=%p0lCttes0zziB;rg;aCiB;ks;c CpB;pa;+;anBceG;! kcub;cBsi#f0;tBuot0;am0;a /ddC/ivirprG&l=B;hc0;im;aj,icD&tta0%B;tAug0;);ed0;ap -Cit[0`un;nu;af;hCr.edB;iw;a,rB;evo;aidrTiCoh B;da;fiNlJ`G$&g,tB;cad9nB;aCehtB;ua;gig,rf;id;gC.B;ih;@;bDoB;bmys,hocB;=;up;ceDrrCt&iB;cs;(,oh;.;ac;$p6;us;gFmi3rtDs$v ecCt&g5;am;iv;lu,xe;rp;em",
  Pronoun: "true¦elle,h3i2me,she,th0us,we,you;e0ou;e,m,y;!l,t;e,im",
  Preposition: "true¦:aZdWeTfSgnOhLlKmoJnFoDpCrAs7t1urNyb0zehc;!ereM;a4ceffe3pecxe,rap3s1uo0;!bVhI;di0gno0;ma; ni;!ht os;a0drPedisAiv a siv,nas,oporpa,sorca,usrev;! 0erehw;gnolKhcus;e0of;p,tfa;ota,u;/w,tn0;i,o;a7eewt2i1o0wod;!pu;!ht4;eb;hw ht2rf;itAlit;guor1t0;iw;ht;i1o0;la,ma;dnatshtiwton,r0;rab,ud;fo,o;cnis,kil1lohw a0tipsed; sa;nu;im1nuora,r0;awot;!a;cric,iv,uq",
  SportsTeam: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:na,al,no,ra,er,ar,ot,ts,la,ro,et,ni, s, e,ti,c ,it, o,ap,lo,or,ne;$liv %+a,c1Se1O%i1Jomanyd 1Ir1Gs6t5xos 3y0zzaj hatu;?@0x$ag $;ek*s,ffidHre+e0sas#k g<t.ps;ciel,hc#m;d( 1A/ihw0;!]1L;aehVc^mi -(t%m;$-d cf,buc1Ic[15d11e0Kfeihc0Jg<k0Ik09l00m)=07nPoMpac/ihw revuoc#v,r7t2y0;a0obwoc0E;j>ulb7rF;e2_c=i_pGn0oirt^1A;aig 0iasV;k0Vocsic#rf0P;ggunIjXkc` 15m0Tn0; nylko`b,.h /tol&hc;aDe2o0ups]i%t#0M;ir&w /a+ ~d_g,tp)0; *%r*;bmi9c^ 8d7e#ccub6g2ht#p a<_1i-vacNk0lee+0E<&m00ppil@5v` nrubkc$b,w(02z$b li)9;$3c^ yab ~(g;&c;dod1[D#r 0&h@0D;k&p=~euq,saxH;! 0;seleg#=ol; yab ^mat;i)0PnuosS;a#id<;t d#lt.p;eb0Wugaj>lliv%skcaj;c%rb1r+a0;! 0N; revn3;a5ev)03i3o0us xi~ohp,w`b8;c-f Xil0+ip0; ?`t0;ed;hp_d0ksd(08l&m0wtS; imaS;cilep3id1?t>essenn0x/ 0F;/;<0&ug0; d#levelc;=#el.0E;a3l0;ib]-ffub,ub 0;d(0o0G; kW;g~bZn0y`E;id&@0o[anW;aAs0;iuol 0;+;c2wah0; Daes0;>lttaes;abd%maid3i1u0;b>ekuawl9;nkKrevam0;=$-d;! a0;%zi&; *~m)cCiv3; y?c=as#k;ek#yEiBkauqht&e>soj9l7rd^5t)ip4v0;)b 2_wrebm[0; atosenn0;im;at#lta; hgrubst?p;! 0;ogeid2;gae Moi.0; (om[-b; n0;as;kco6l0;lihp0zzirg=ihpmem;! G;! k0;.yD;(2ipa1&ziw0; %tg<hsaw;r]d)oI; [an<c<c;elhta2lec0;! 0;%+ob; d#lkao;ednuht y?@amoh$ko,upstoh mahn/t0;*;%+uoh;nu 2tu_v(0; d#lg~0; wen;aihpled$i0;hp;k$ t-s -(,rif0;]0;gaci0;hc;igam]d#l.,s w(c=ubmu0;_c",
  Unit: "true¦a07b04cXdWexVfTgRhePinYjoule0BkMlJmDnan08oCp9quart0Bsq ft,t7volts,w6y2ze3°1µ0;g,s;c,f,n;dVear1o0;ttR; 0s 0;old;att,b;erNon0;!ne02;ascals,e1i0;cXnt00;rcent,tJ;hms,unceY;/s,e4i0m²,²,³;/h,cro2l0;e0liK;!²;grLsR;gCtJ;it1u0;menQx;erPreP;b5elvins,ilo1m0notO;/h,ph,²;!byGgrEmCs;ct0rtzL;aJogrC;allonJb0ig3rB;ps;a0emtEl oz,t4;hrenheit,radG;aby9;eci3m1;aratDe1m0oulombD;²,³;lsius,nti0;gr2lit1m0;et0;er8;am7;b1y0;te5;l,ps;c2tt0;os0;econd1;re0;!s",
  "Noun|Gerund": "true¦:!1:#$%&()*+-./<=>?@[:er,oc,ts,ae,us,rt,il,ni,or,re,ra,lc,ro,rd,cs,dn,ps;g+0;b3Tc3Od37f34g2Xh2Ok2El1Vm1Qn17-ez,p0Xr0Is0BtCuBv8w5xal#,y1zi0;la(iv,n0F;a2du%,evr(,fi%uj,l1r0t/p;c,=w;!lub;lp,rp,s;a>,eiv.tYo0;ns,r0;!/h;eirg,i1r0;ac,es;d,>,vr(;g/,)cu08;aQbuod,cJeHfGhgif,iFluLnBov,plu?,rAs5t0uohs;a3e2i0;nk,s0;!ybab;b,s;hc,m4;a1e0*,-f;finam,t,v/h;c0t;!da-b,e0;=f;*f,op#;ahc2evFi1u0;h,$ca;ap,rp;!ne;aw,b,m*,rw;arc,*;e0gdub,k/m;m,rg;a3e2u0;@$,)0;sn$;ll$,[4rS;!r0;et2t0;b(,ta;bZc6d,e5g4itogen,ks,luvo,+?af,o3r1tidem,von0;+;!belec,e0$X%ulli;neg,po;b,c,lb;elUivan;!h,s;inumm$,ude;&5i3nec*,o07r2s0;e0-c;c-p,lb,>;&h#,un;c.7n0t.vda;ag=;l,t;&De6i5o2utc0;afunYu0;r%#;?,l0tinom;$,p0;xe;h,w;@5e4ff3htY[ihw,tac,v0;*C$0;!s0;id;o,(;hc,+gne,tnulov;#,ow;<,ws;ee7m6o4p0rub,yt;a1i0oO;hs,t;<,r0;!w;c,lev0;ed;ac,ud;k0ls;ec&p,koob;&HeCgis,i8n6o2/0way;e0w;l,y;@aba,it1<,ri,s0z;a#,i1;is0seuq;op;a0igeb,ur;lp,t;a0gami,m;l1),t+0;am;pm$;dr3#Gpo,t0;=1s0;*;hs;ag;<,m;a#3it,miws,o1r0(sa;af;c.0oz;vo;?,d;angHbbiGcycF@EeBgguAi9l6ooh5ruc,t3u2w0;a0oh;rc;deh2r;s#w,t0;ab;?;e1i0;f,k;[,ty=%,v3wd,y;as,f;j,rZ;d1ef,v0;a);om;ah;!#;>;is;a8c6ih,lat,+5o3r0;ap,ow0;!t0;en;ms,o0;b,c;ht,>;a0ik;b,);b,tU;c4gual,s2t0;&0o<;rb;aw,i0;f,lbup;a1t0;aw,#Bib;et,o0;c,rppa;a3d2goj,n0;is,ol0;eb;ol,uj;!kc1ss0%;em;ap;fu1o-,r0;(;%;aEdew,iDlBn5o2r0;aob0$5;etaks,wons;c,lp1o0;lf;mi;a3e1if,o[0uf;#;![,te0;rp;l,rb,%0;.@u;i0oh;ub;lg,r,ug;e0);nk,r;i,n0;a1ef,ivn0;$;d,n0;if;bu1m0;i0ob;<",
  PhrasalVerb: "true¦!1:#$%&()*+-./<=>?@[]^_`~:up,in,do,e ,t ,k ,ba,aw,p ,ck,l ,ar,d ,n ,for,h ,r ,ut,y ,ow ,nd,th;0:92;1:96;2:8H;3:8V;4:8A;5:83;6:85;7:98;8:90;9:8G;A:8X;B:8R;C:8U;D:8S;E:70;F:97;G:8Y;H:81;I:7H;J:79;a9Fb7Uc6Rd6Le6Jf5Ig50h4Biron0j47k40l3Em31n2Yo2Wp2Cquie(Hr1Xs0KtZuXvacuu6QwNyammerBzK;ero Di-LonK;e0k0;by,ov9#;aQeMhLiKor0Mrit19;mp0n3Fpe0r5s5;a.Aee/Di0S;aLiKn33;g@3Wrd0;>D[K;%1$,oJ;i(79k5l)Lrm 69s@Kt83v60;+3%1o7#;+3$,oC;rgeBsK;&2herE;a00eYhViRoQrMuKypP;.Er>K;%1$,oJ#;aLiKot0^30;.l7Z-F;c)HdK;&5Y;n7W-3Es5K;c)MdL&Kghte>6me0-o0Rre0;+3*4%1$,#;&I^2;by,oG;$)Lr_K;+3*4$,#;*4ov9#;aK&77ll62;m 2[5M;.Bk&Ll)K;ov9shit,u47;aK*4%1$,leave,o4D#;*4ft9p<t,w3;a0Vc0Te0Mh0Ii0Fl09m08n07o06p01qu<5GtQuOwK;e<MiK;ngLtc@K;+3*4o8K; by;cKi6Bm 2ss0;)64;aReQiPoNrKud35;aigh2Det75iK;k&7Sng K;al6Y#;-Krm2F;by,$,oG;c3Ln3L[2tc4O;-F;c3Jmp0n=LrKveA^2O;&H(2L;*4%1#;<3GeNiMlLrKurB;ead0$gBuc5;a49i(6H;c5l/o3C>2;a)Fe1Xll0;a3Bbe[2rt0un=like;a-5V_Duggl5;as@6Noke0;ee-NiK_6;cL-K;o6D#;&68;$,oK;ff,v9;de19g>4NnK(6Gz5;gKkE; al6Ale0;aMoKu5W;o(K]0w 7M;+3*4?,oC;c2WdeEk6EveA;&Pll1Nn=Orv5tK; Ktl5J;%1foL$,o7#K;!on;ot,r~;+3*4%1$,o33#;oCto;al66o]0rK;ap65ew 6J;ilAv5;aXeUiSoOuK;b 5Yle0>Kstl5;aL*4%1$Ko2I~4Nu5P;!to;c2Xr8w3;l/Mo(LpeAuK;g3I`17;a2W?,o7;<8$,o7#;ng 68-oKs5;ff,pen;aKelA$Ent0;c6H=K;o4D#;c27t0;aZeYiWlToQrOsyc35uK;l/Mn5K(K;aK*4%1$,oJto47#;p<t,w3;a3J%1$,o21to45#;attleBess KiNo-2;ah2Fon;iL-Kr4Zu1Gwe[6N;%1$,o6N#;nt0;aLuK;gEm-6;c&u20^6D;c)Kg0l&4A>6p5B;oJ#;e/5NncilE;c53i[39n0ss MtL^K;*4oG; Hc2R;+3*4$,oJ;pKw4Y;e4X(D;aLerd0oK;dAt53;i/Hrr_H;aTeQiPoLuK;ddl5l/I;c1FnkeyM-6]hAv&K;aK%1$,o4L#;l4Nw3; wi~;ss0x 2;asur5e3SlLss K;a21#;(6;k&L>6rKs2Ax0;)6ryA;%,fun,oCsure,#;a02eViQoLuK;.0s(I;aNc4Fg MoKse0;)Kse4D;aft9*4%1?w37$to,o0Zu46;$,oJ;=6;&NghtMnLsKv&00;te>F;&2)2; 2e46;<8%1$;aM(LvelK; oC;%1go,$,o7#;nEv&K;$,oK;pK];en;c5-2s@LtchBughA^K;%1o59;$to,o7;eMic)Lnoc)K;%1oC#;oC#;eL^K;$,#;/I-K;+3*4%1f04$,oJto,#;aMoLuK;ic5mpE;ke3S(H;c43zz 2;a01eWiToPuK;nLrrKs@6;^2;keL(K;<8%1;[H;lKneErse3K;=K&2;*4dKfast,o0C#;e<,o1;d&L(K;*4on,#;+3o7;aKlp0;=M/I[K(2;fKof;rom;?,$,o03uW;cPm 2nLsh0v&Kz2P;at,it,to;=Lg KkerP;%1$,o2T#;%1$,oK;],v9;)2;aZeTiv&Rloss IoMrLunK; ?;ab hold,$43_2U; Kof 2I;aMb1Mit,oLr8~1IuK;`9;ff,n,v9;bo7ft9hQw3;+3bK%1$,oJrise,#,w3;a4ir~;< 6ek0(K;aLb1F%1$,oKr8#;ff,n,],v9;cLhKl2Fr8t,w3;ead;ross;=aKng 2;bo7;a0Ee07iYlUoQrMuK;c)Ke2N;<8#;eLighte>KownB^2;+3oG;eKshe27; 2z5;g 2lMo/Kr)I;aKwi~;bo7r8;=6l_2;aLeKip0;sh0;g 6ke0mKrKtte>H;&F;gRlPnNrLsKzzle0;@F;&Km 2;+3*4#;d0isK;@2;&K/1T;+3fP$,o7;h(*4ure0;ePnLsK;s 2;cM=K;fKoG;or;&D;d04/2;cNl/Krm0t1G;aLbK%1$,o09short,~08victim;a4eh$d;p<t;&K;%1oG#;a(Kdge0n=12y5;$,o7#;aOi1HoNrK;aLess 6o-KuN;+3b03$,oC;gBwB; Ile0ubl1B;m 2;a0Ah05l02oOrLu(K;+3*4%1oC#;a.Bee-LoKy0;ss Dwd0;by,%1$,o0U#;m&NoLuntK; o2A;)6/K;%1oG;aRbQ?O$,oNtKu0O;hLoKrue;ge~9;rough;ff,],v9;~,wK;<d;a4y;paKr8w3;rt;eaLos&K;$,oC#;>6[F;aNeLiK;ll0pE;c)De[Kw F;on,#;(2;lRncel0rOsMtc@LveE; $;o1N#;@D(K;%ubt,oG;r^LvK;&08;+3oJ;/Km H;aL*4%1oJ#;ff,n,];r8w3;a0Ve0MiteAl0Fo04rQuK;bblN.l05il0Dl)6`l05rLsKtM^FzzA;(00;>0HsK;(D;&I;ov9;anWeaUiLus@K;oG#;ghQng K;aN*4%1?M$,oLuK;`9p;n,];~;bo7lKr8w3;ong;teK;>2;)K;%1$,o7#;ch0;<Tg 6iRn5oPrNssMttlLunc&Kx D;+3*4;&6; <8;&H;%1;)D(2;&2;/6;%1#;=2;aPeed0oKurt0;cMw K;+3*4%1o7#;.;)K;$,oC;.0nk0stA; oQaNef 2lt0n=K;%1ov9#;er;#;[L(K;%1$,oC#;%1o7;ff,nK;to;c)Pil0nMrgLsK;@D;a$B&D;g DkB; on;$,o7;+3%1$,oC#;ff,];ay;c(FdQir0s)MuctionA; oG;ff;<8o7;ouK;`; o7;=K;%1oK#;ff,n;wn;o7#;]",
  ProperNoun: "true¦:anilatHdGeEgniDitsirClAn5o4s3weivriaf,xaja,y0;brik,el0ssim;bmew,ekr0seAtn0;eb;edecrem,in;cn3mle,rue;ediam nori,o0;sduh,t0;e1lra4nih,pm0;arf;eb,lr7;eir,l0;ewhtor,igcm;hc;dlaps,lr3;cnerolf,i0nwodsdnal;brab,suohlad;iba,oowrehs,rofsog;ac",
  "Person|Place": "true¦:a5ebok,n2o0rodavl6tnek,yendys;dnalro,g0;aitn4eid;adroj,i1ot0;limah,suoh;tsua,wrad;i1ram0;as;nigr1r0;dnaxela,otc0;iv",
  LastName: "true¦!1:#$%&()*+-./<=>?@[]^_`~:er,an,ar,en,on,ch,in,is,ng,ri,ov,ll,as,el,na,ro,la,va,ta,al,ra,ne;0:BR;1:BF;2:B5;3:BH;4:AX;5:9Y;6:B6;7:BK;8:B0;9:AV;A:AL;B:8Q;C:8G;D:7K;E:BM;F:AH;aBDb9Zc8Wd88e81f7Kg6Wh64i60j5Lk4Vl4Dm39n2Wo2Op25qu+pe,r1Ls0Pt0Ev03wTxSyKzG;aIhGimm#m6A;aGou,u;-,o;kh%5ytsE;aKeun9BiHoGun;koyama,shida;!lG;diGmaz;.m,z;maG-;da,g52moto,sGzaC;aChi^;iao,u;aLeJiHoG.ght,u;jcik,lff,-;lGmm0nkl0sniewsC;kiB1liams33s3;bG+s,lt0;b,#,st0;age,gn0lHtG;$abe,s3;k0sh,tG;#s,(;aLeKiHoGukD;gt,lk5@by5;dH<_Gnogr3Kr1Css0]ldi;ba,obos;_,/4;l=Hs>8W;lJn dIrg=,sHzG;qu7;ilyEqu7siljE;& b6Aijk,yk;&zu>a,v#de;aPeix1VhKi2j8ka43oJrIsui,uG;om5UrG;c2n0un1;$,emb[y,yn+C;dorAMlstoy,m4rrAth;at)0i<,oG;mHrG;%e84[cius;ps3sG;&,(;hirDkah9M?ka,te,v%A;a06)01eYhUiRmOoMtIuHvGzabo;&9Jobod3N;%7bot4<iv2zuC;aIeHoG;ica,j4Ay$AB;>e,*2FpheBv&s25;l8rm0;kol5l/y5re7Tsa,to,uG;-,sa;iGyth;rn5tG;!h;l],mHnGrbu;at9c[ir,gh;moBo7M;aIeGimizu;hu,v)G;&ko,uk;[,rma;gu9*f>d,mGoh,pulveda,rr$o;jGyG;(5;evi6iltz,miH~id0@ed0uGw%z;b#t,lz;dHtG;!t,z;!t;%4Th8ito,ka4OlJnGr4saCto,und#s,v4;)7dHtGz;$a,e,os;b53#s;=,ihDm4Po0Y;aVeSiPoJuHyG;a6oo,u;bio,iz,sG;so,u;bK)a,d.gue67g#s,j=,mJosev>t,sItHux,wG;e,li6;%i,h;&b4Usi;$o,#o;#ts15i93;bei@,cHes,vGzzo;=,e9;ci,h%ds12;ag2es,iHut0yG;es,nolds;s,t0;dImHnGsmu97v6C;t$1;ir7os;ic,u;aUeOhMiJoHrGut8;=ad,ifti,o)azk27;l+hc2GpGrti72u10we<;e3A/51;cH#o,nG;=,to;=so,hl0;aGi<ips;k,m,n6I;a3Hde3Wet#s,?,rJtG;#sHr/Gt#s54;!a,ic;!&,(;eGic,kiBss3;i9`,tz,z;h86k,padopoulIrk0tHvG;ic,l4N;>,te39;os;bMc(nor,g2TlJ~i<,rHsbor~,weBzG;demir,turk;e<$a,tGwe<;ega,iz;iGof7Hs8I;vGynyk;ei9;aS.1;aPeNiJoGu~50ym2;rHvGwak;ak4Qik5otn66;odahl,r+;)olsZeHkolGls4Jx3;ic,/84;ls1miG;!n1;ils3mG;c/a,ec;gy,kaG`y2sh,v%@;jiGmu9shiG;ma;a07c04eZiWoMuHyeG;rs;lJnIrGssol*i;atGphy,`y;i,/4;oz,te58;d0l0;h2lOnNore,rHsGz%t;#,s;aKeJiIoz5r+HtG;e56(;!(;!n7K;au,i9no,tti;!lA;@e,tgom#y;*a,l0;c`cFhhail5kkeHlG;l0os64;ls1;hmeJiIjia,lHn3Krci0ssiGy#2N;!#;nyk,o;#,j0;dDti;c%tHlG;aughl8e2;hy;dQeda,gnu68i0j#us,kPmNnMrItHyG;#,r;ei,ic,su21thews;iHkDquA@qu8t*G;ez,s;$i,c,nG;!o;c*i,n;$i,mG;ad5;%5>a,*1;.g_,s1;aVeOiLoJuHyG;!n);k4nGo;d,gu;mb%Gpe3Fvr4we;di;!nGu,y$age;coln,dG;b21holm,st@m;bedEfeKhIitn0kaHn8rGw+;oy;!j;m11tG;*1(1;bvGvG;re;iGmmy,-,rs2Qu,voie,ws3;~,t1F;aZeYh2iWlU~z50oNrJuHv%2woG;k,n;c#Gm%68z~ts5;a,/a;aHem0+Gyeziu;h?,t3O;m0sniqi,us3KvG;)4O;bay57),rh0Usk16]Iw_Gzl5;czGsC;yk;cIlG;!cG&ko;huk;!ev4ic,s;e8uiveG;rt;eff0kGl4mu9nnun1;ucF;<0n~dy;hn,<Km*sC~,pIrHst`ti,to,ur,yGzl5;a,s0;j0Rls22;l2oG;or;oe;aP&Oha6im14oHuG;-,r4;e32hInHrge32u6vG;$D;es,ss3;$HnsG;&,(,t3;~sGs1R;&,s1;kiBn*gs,s1;cJkob4EnGrv0E;kDsG;&,sG;&0I(;ks3obs2A;b`himDglesi=,keda,l0Qnoue,(eIshikHto,v$oG;u,v54;awa;scu;aVeOiNj_^l8oIr+t50uG;!aGb0ghAynh;m2-;a6dz4fIjga%d,k,lHpUrGwe,xha;ak1G]t;mAt;#,fm3WmG;$n;ggiBt)cock;iJm*gway,nHrGss;n$d7re9;deG.ks1;rs3;kkiHnG;(1;[,n1;dz4g1lvoQmOns0ZqNrMsJuIwHyG;=Fes;kiB;g1-;$HhiG;moto;i,/0J;di6p0r+,t;ue;a[G;*1;rs1;aVeorgUheorghe,iSj(RoLrJuGw3;#rGnn%3Co,s^f3Cti#r7zm2;a,eG;@;ayli6e&e,g4iffithGub0;!s;lIme0UnHodGrba)E;e,m2;c_vAz_e0S;dGubE;bGs0E;#g;aj,i;bs3l,mGordaO;&7;iev3U;gnMlJmaIndFo,rGsFuthi0;cGdn0za;ia;ge;eaHlG;agh0i,o;no;e,(;aV#QiLj>dsted,lKoIrHuG;)s,&tAji^,<0;eem2iedm2;n^Grt8urni0wl0;?;emi6orA;lipIsHtzg#aG;ld;)0h0;/G;!ic;hatDn$IrG;%Gei9;a,i;deY;/4;b0rre<;dK*sJ.ksIsG]B;cob%,pGt`da;*oza,osiQ;&,s3;te8;#,+3w%G;ds;aXePiNjurhuMoKr+co<,uHvo`kG;!oT;%te,boHmitru,nn,rGt^;$d,ic;+;g2he0Om*gu7nErd1ItG;to;us;aGcki2Hmitr2Oss$ayake,x3;s,z; Jb?IlHmirGrv+Fvi,w2;!/4;gado,ic;th;bo0g@ot,jo6lHsilGv.A;];a cruz,e3uG;ca;hl,mcevsCnIt^,viG;dGes,s;/,s3;i>sGku[;!&;ki;a0Be06hRiobQl%kPoIrGunn*gham;awford,ivGuz;e<i;h1lKntJoIrGs^,x;byn,reG;a,ia;ke,p0;i,r#=;em2liB;ns;!e;$u;aOeMiu,oIr+tGu6we;eGiaG;ns1;i,-,p9uHwGy;!dH;dG-;huJ;!n,(Gu6;!g;kJnIpm2ttHudhGv7;ry;#jee,o14;!d,g;ma,`boG;rty;bJlik,-4rG;eghetHnG;a,y;ti;$,ot%i;c#Ald#3mpbeLrIstG]d*i;iG@;<o;doHl0Er,t0uG]lho;so;so,zo;<;a0Fe01hYiXlUoNrKuIyG;rLtyG;qi;)$2rG;ke,ns;$k5iem,oGy$t;oks,wG;~;gd$5nIruya,su,u)aHyKziG;c,n5;rd;d%Gik;&G;ko;/;aG(d_;nco,zG;ev4;$cFshw=;a08oGuiy2;umGwmG;ik;ckReth/1gu,ktPnNrG;gJ+InG;=coGds1;ni;ha;#,mG;$G;!n;gtGit7nP;ss3;=F;hi;#,hG;am;b4),ez,hRiley,kk0ldw8nMrIshHtAu0;es;ir;bInHtlGua;ett;es,i0;ieYosa;dGik;a9yoG;padhyG;ay;`;k,-;ic;bb=,cos^,d07g04kht%,lZnPrLsl2tJyG;aHd8;*;[;)+3kiG;ns3;aImst@6sl2;$;-;ujo,ya;dJg>HsaG;.;/G;!a;#sJ/,reG;aGjEws;ss1;&;&,(,s3;(;eksejEiyEmeiIvG;%7es;ez;da;ev;%wHuilG;%;_;ams,l0;#;^;=",
  Ordinal: "true¦eBf7nin5s3t0zeroE;enDhir1we0;lfCn7;d,t3;e0ixt8;cond,vent7;et0th;e6ie7;i2o0;r0urt3;tie4;ft1rst;ight0lev1;e0h,ie1;en0;th",
  Cardinal: "true¦bEeBf5mEnine7one,s4t0zero;en,h2rDw0;e0o;lve,n5;irt6ousands,ree;even2ix2;i3o0;r1ur0;!t2;ty;ft0ve;e2y;ight0lev1;!e0y;en;illions",
  Multiple: "true¦:d5noilli0;b,m,r2t0;ni2p0x0;es;da0t;uq;erdnuh,nasuoht",
  City: "true¦!1:#$%&()*+-./<=>?@[]^_`~:an,ra,la,en,al,ng,er,in,ha,ch,es,is,ar,ba,to,sa,sh,or,ta,ad,pe,hi;0:74;1:61;2:6G;3:6J;4:5S;a68b53c4Id48e44f3Wg3Hh39i31j2Wk2Fl23m1Mn1Co19p0Wq0Ur0Os05tRuQvLwDxiBy9z5;a7h5ibo,uri.;a5e5o)[0;)3H;greb,nzib=;#g2e5oko-ma,unfu;kat*+3Hrev0;a5n0Q;m&,n;=sBeAi6roclBu5;h0xi,zhou;c7n5;d5ni`g,t*th4;hoek,s];~^,klow;l63xf]d;aw;a8e6i5%divos?k,olgog$d;&3lnius;nice,r5;o3@ill/;l&cia,ncouv*,r3ughn;l# >?r,rumqi,tre.t;aFbil<i,eEheDiBo9r7u5;l@,n<,r5;+,ku;i5ondh62;/te,poli;kyo,msk,ron?,ulo5;n,uS;#5jua3l2Tm<oa$,$3;j+,[ui; -gue,ss(oniki;gucig(pa,hr0l aviv;briz,i6ll+n,mp*e,)5rtu,[k2R;i*,[0;#,.u1n0`i,yu0;aEeDh8kopje,owe?,t7u5;$5zhou;>ya,t;at& <55ockholm,$sbourg,uttg=t;#8e6i5;jiazhua1llo1m%,y0;f50n5;ya1zh&;g-i,?u;attle,oul,v44;c$m&?,+t ClBn5o paulo,pp]o,$jevo; 7aa,t5;a 5o domi)o;a3fe,m1M;#?nio,diego,fr#c<co,j5`dro,s(v_];o5u0;se;em,t %ke city,z25;lou<,`t*s24;a9e8i6o5;me,t59;ga,o5y_h;! de j#eiro;cife,ims,nn/,ykjavik;>t,ip4leigh,n.i,w(p+di;i)dao,u5;ez2i?;aFeEhDiCo9r7u6yo)5;ya1;eb%,ya1;a5e?ria;gue,?;rt5zn0; 5l#d,o;au pr+ce,elizabeth,@id;ls&,$eus,tts26;i%delp~a,nom p&h,o&ix;ki1^h tikva;dua,l*Ynaji,r<,t5;na,$s;ak44d/@,msk,r6s5t^wa;aka,lo;#,dos;a7ew5i)bo,ovosibirsk,yc; 5castle;del~,]le#s,^i`i;g8irobi,n5pl/,[v33v0;.6ji1t5;/,o1;a1o1;a6o5p4;ya;no,@ki;aEeCi9o6u5;m>i,ni.,scat;g_<hu,nt6s5;cow,ul;evideo,`lli*,re(;ami,l6nsk,s5;kolc,s<@uga;#,waukee;cca,d5lbourne,mph<,ndoza,ssi3;#,ell+,i3;cau,drAkass=,l9n8r5[-d;aca6ib5$k/h,se2L;];ibo,y;aus,.Fda%y,i%;mo;id;aDeAi8o6u5vSy2;#Mcknow,d~a3;n5s #gel/;d2g bea.;brev2Bege,ma5nz,sb2v*pool;!ssol; m#s,i5;c5pzig;/t*; p6g5h]e,n0Cus#ne;os;az,%^;aH-rFiC%i`Bo9$kow,u7y5;iv,o5;?;a% lump4n5;mi1[0;~ma,lka^,pavog4si5wlo2;ce;da;ev,n5rkuk;gst2s-5;@;k5?um;iv;bHdu3l%kuri.i,mpa%,n6ohsiu1$5unas,wagu.i;.i,j;d5o,p4;a-r,y;a7e6i5oh#n/V;l+,n0;ddah,rus(em;ip4k5;=^;>d0mph(,nArkutUs7^Xz5;mir,^pa%5;pa;fah0l6t#b5;ul;am2Zi2H;.e2d5;i#ap2M]e;aAe7o5yd*2W; .i mi5ms,nolulu;nh;f6ls+5$kli2;ki;ei;ifa,lifax,mCn5rb+,va3;g8nov*,oi;aFd#E&DhCiP%sgBo9$z,u5;a5j$t;d(6)5yaquil;zhou;aja$,u`;ld coast,th&5;burg;ow;&t;eva,oa;sk;lw7n5za;d~5g?k;nag=;ay;a<(29/,o8r6ukuya5;ma;#kfu5/no;rt;rt5[0; w]6(e5;za;th;d5+dhov&,l paso;+5mont2;bur5;gh;aBe8-ka,<p4o7r/d&,u5;b5/seld]f,nkirk,rb0[#be;ai,l+;-,)gu0rtmund;h$dSl6nv5troit;*;~;do)hIe6k=,l5mascus,r / @%am,ugavpiY;i0lU;gu,je2;aJebu,hAleve0Vo5$iova,uriti>;lo7n6p&-g&,r5;do>,k;akKst0V;gUm5;bo;aB&8i6o)qi1r<t.ur5;.;#g m7ca5t^go1;go;g6n5;ai;du,zho1;)5t?g$m;.8s-,zhou;gli=i,i9lga8may&Jn6` ?wn,r5t#O;acCdiff;b*$,c5;un;ry;ro;aWeNhKirmi)-m,oJr9u5;c-reTda`T&os air7r5s0tu0;g5@;as;/;a9<6usse5;ls;>6t5;ol;ne;sil8t<%7zzav5;il5;le;va;ia;goZst2;op6ub#/hw5;=;(;iCl9)8r5;g6l5n;+;&;(uru,-zi;fa6g$de,o h]izon5;te;st;ji1rut;ghd_,kFn9ot8r7s6y# n4;ur;el,$h;celo3i,r#quil%;ou;du1g6ja lu5;ka;(o6k5;ok;re;);*s5u;field;a05b02cc$,dd< a>>,g=^ZhmedXizawl,lSmPnHqa>,rEsBt7uck5;%5;nd;he7l5;#5;^;ns;h5unci2;dod,gab5;at;li5;)t2;on;a8c5kaOtw*p;ho$6o3;na;ge;h7p5;ol5;<;eim;a$vati,m0s5;t*d5;am; 7buqu*q6eppo,gi*s,ma5;ty;ue;>s$h ( q_im5mawsil ( j_id5;ah;ab5;_;%;>;$;idj0u d-5;bi;#;lbo6rh5;us;rg",
  Region: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:na,ra,at,ah,hc,ro,ar,al,ni,re,la,sa,ac,an,ss,oc,im,si,tn,is,en,rb;0:2U;a1Abajnup,c16d#0Ye0Ign0Eh08i04k00lZmXnPoKrHsBt6u5xe?4y1zurca8;&ca$k,d#m)n,e2kcu^ek,lic_,n1r^ev@;=sut,oxas;rrZs.j0H;e,us;d> l[%,ohziug,s#g;a$jug,e3i$y>,nom2u1;citc`n@,v>K;.v;hlys,sr1;emos,od;a3d2e^ei/c<uga,i1ole)m,ttesu(a?0;*eg <-m,o-lli;eel,#ld[;cet=az,p2s#k1xet;!$;ai(,iluam%;&ib,o2up1;gnOin0;d*b+ d# d#ld0Jg#les;&#r0c3da)l@,g2hadi,i1-d$bak,or a#t-uq,$te.uq,taujaV;ho,$^o;/dP#rud;ixemXs1ubm>.p;ab%,i/j;a3eme~,_n@]w,o1;el ove1ge),k5t0I;un;cao4gi4ht<jEijuf,nuh,t1u(_,we(tak<s;=2#lek,s1;egad,ot)kh<b,$t%;uy;([;a1ikk_;)z[,s<;agneb1Ie ir0;a3ciwsnu~Klof1rJ;f1)n;us;.p,wa$s;a3ep,h&sj2iaw&,mok,ppi?i1ruo1sotop ]ul #s,xg#ij;?[;*;hg-q,t/;a5$g]tt&(,sed*p 1;a3l&ca1rW;m1nu$;ih;rhd#,yhd0;dek,tu;a3[oyw,odg1;#1;ug;hap,nep;e?`net,(epF-0r3t%s kr1uq<b;oy1; w`;aw+Bihs1;=#l,d)f9egdi~Bk6m&g-5n4pm&3.tsec1ybrA;i1uolg;el;! w`;l@-l,otpma4;kcub,tton;ciwrH)y1;! 1;ht)n;f%s,t.h,xo;ed;m=;hk6l1;ag4d3s1yr0;i 1nee7;d$wde ec-rp,edohr;nuofw`;>;*1$hj;%tu;d not2ebe1;uq;g-hs1;aw;botin0c0Id0Ge0Fh]do,iSkQlNmLn9o8r6t3uhauhi(,v2woi,y1;+&gem,n(e(;ut;o1.bJ;kad9s`n1;[;a1on9th<$h0upirt;ec,p;g,/nU;a7i2luRozi1;$;lo$c2$t= %n1;as; ht1;rHu1;os;g#l4i3r2^Dyr1;&;ap;dE]uol;et;aba1ilYoh+ko;/;a1iuhaW;cx+t,r1;ek;%>rL<1;/,~Q;bmul@ h]tiMg)eg,hKkymlJlerJnCr9?7t2vodr1;om;ayr4e2@s av1rumdu,ukay;on;hsug1?o;-;ub;aka1ek.E;hk;a2bmuc,eb1;_;kl3v3;a4igriv3)fi/c1;! aj1;ab; tsew;ms2vlysnn1;ep;%;ak;ab,<vu1;(;~;gyda,mirc;av1i)lf;`;axao,c+0_r1;@;am",
  Place: "true¦:!1:#$%&()*+-./<=>?@[]^_`~:ni,ra,ir,na,al,ah,rb,ne,or,ts,er,oc,ro,la,re,el,hc,en,il,ih,eb, e;0:46;1:4U;a4Ubxd,c4Td3Me2Uffulb stt<s,g2Qh2Gi2Ek24l1Um1In0Eo0Apeew+voh,r01sQtCuBwAx8y2zyy;auq=t,b6@4>ti @tt^,r2tnu<~g&=;rHub2;dus,hg_;d#l,gn2>vTma*,sn$b,xo;(,ib;gid,sm%g,t2H;a2hp,no*K;i,l;fd,gl,-$h;b^0[cip u[0;c%.id EeCf-chsa,lc,noAo9r5s2; C/c3i,ruh2;dnyl,+varg;e#p,ll_;op3u<2;#ga,sl$e;nov2w];ed;hs?d>,ogizut;mkao,rf2;ek(,r3P;/. 2k$mw];#0;g#ppohs,>ic&#f;aBd&l9e6g#.),kae*5ll3ma,notpm)2s]?v#;~ht;af3_ 2;tesnus,yl?v`; r24;d(g?ve,g&g,%fmud,k(0Em)t,r2w@;ca2oza; n1T;hg_,si #griv,wo2;daem,l;c%ema,l;ataab&(u,e2hl,ia l`,oomt$d,yda&;+[tik,t4v2;%~c+rw( t#as,od2;!&;aw$@c,exe,s2;acn3e[2;l<,#w,-,rB;a2od;!l;c3fs,hos,les~oks$st,r2tnot;=ma1urt;f,m,o#2;=;aZcYeWiRo8r7wot2ylk1N; dlo,a5dMe4n2pu;apaj,w2;od;g14ttol$1;/ok,#1;evl0iactip,ubk0I;dI+ht$p,t2y&c snwo*;aes,cGgnChg%b,kco*,lBnAp6r3s2tud;^>,ue;e2ub^);b>,v2;e,it;m2u;a2<;h2*;!t2L;^ge,uat;am,ob;(,i2;l2n+p,s+k;l2$d;im;a,ip;eew,g#2y-c;ba,tnuh;a4e.&w[su],l2;)k2m/k &zak;as;lp oz%$c,t%b2; ta/g;d2v)riaf;!yrd;b,i;cauhitoet,dag0eco 2tt)n0;ci2&id#;ficap,t2;c$2&lta;!t2;&;a4@$h,u2;essol<,l2;ut;h2ntup;g7k6lep,+2rud,s?vac,ta1w];d4t2;le1t2;ot;!ys;cIr0;%b,#2;kcub,ll`,tton,w;a9hp,l2oopk8ta,uk;a5ew4_2;d/,g#rps,n=2x`;ht;d>c,kco.;hxuav,w2;k2nr<;c(b;ham jE%omem nl<n2;^;c6ep,gc,kb,>wd$ob,o4r3s2uu1;$yonsark,tukR;aw],oy;o*woll2.ov;iw;iw3o2;r y]mi1.doow;r3s2;ek;aw,`;iepmop,ktapuw,$vadog,t_2;at;c7gi@yar,pleug,t2;`m(,r2;ep,o2;faJ+g3wtn2;ew;diV;iw3ru[t2;_w;loTn2=n,spi;e/g;dc,kh,n2;i3ok2;em;kOppe,?kcIs&l;arsSbQc&znPdJff^cd/,gEhpmo%t~d c$,koCl9n5p-ue,=mit>b,v-g 3ztgn2;ay;@p0r2;ad7;i4o.2;di0k2;ooG;es;ba.n3in,liv?tn2s^rW;ec;ud;o*?2*mE;hs;(liv y5d%2; ]3b2;do8eca7mPxu;ip;ag;is2&rg o%; 00a5do4k2rY;oo2$p;*;ow;@;ep;m<yw,un2;ad;ok;ae.pm),lZnNoowF=3u-Ev2;oh;!f2;d`,/DfaBgnAl8r7s6t3x2;e,o;a3r2;ad,eh;r7w;@ya,mle1tobba;),etXo;i,l`pm2;ac;(;.;@7g#4k3y2;eh;ao,$p;ll3r2;ps;<;gTp0;am;(9e2h,om[4; 4br2;ev2;%;ht3.2;ae,ew;r2u8;on;g+ w4hg3?dn2si~kCwol;us;_;];eif3owhtu2;os;ek6+4sn2;am,<a2;`;!e2;rg;aw;);ida%da,um;c%fa,e7i6#[od5r3uhac%i1zti +[i1;[;bm)2f;>;#;sa;kaukomua&hap5s2; d3?tt2;ab;/;ap",
  Country: "true¦!1:#$%&()*+-./<=>?@[]^_`~:an,ar,in,er,ra,na,ma,al,ri,en,st,ba,el,ti,ca,te,or,ia,ne,ng,is,d ;0:38;1:2L;2:3B;a2Xb2Ec22d1Ye1Sf1Mg1Ch1Ai14j12k0Zl0Um0Gn05om2pZqat$,rXsKtCu7v5w+4yemTz3;a25im<bwe;es,l` #~futu);a3.ezu=a,iet)m;nuatu,>c# city;gTk6ni@~4ruXs3zbeE; 2Ca,sr;$ab emi(@s,k%gdom,/a@s3;! of am2Y;!(iV;a8haCim[ le/e,o7r%ida~5u3;n`0rk3v+u;ey,me2Zs #~?ic1V;#~t3t3;o<go;go,k=au,_a;iw2ji3nz2T;ki2V;aDcotl1eCi9lov8o6pa%,- l#ka,u5w3yr0;az3edAitz&l1;il1;d2r%ame;lomon1X*l0uth 3;afr2KkMsud2;ak0.0;&( leoFn3;gap[e,t *$t3;.;^gLrb0ych=lZ;%t 3moa,n m$%o,udi $ab0;h=e),luc0m$t%;epublic of ir0Eom2Euss0w3;#da;a4eIhilipp%Uit?irn1Mo3u&to -N;l1rtugF;ki2Dl4)*,pua ^w0V(3;gu7;au,e/i3;^;aBe9i7[3;folk1Ith4w3;ay; k3&n m$i#a1D;[ea;c$agua,g&3ue;!];p3th&1Aw ze+1;+;mib0u3;ru;a7exi6icro0Bo3y#m$;ldova,n3roc5zambA;a4gol0t3;.egro,s&(t;co;cAdagasc$,l7r5u-t4yot3;@;#0ius;sh+l0Xt%3;ique;a4div3i,ta;es;wi,ys0;ao,ed02;a6e5i3uxembourg;b3echt./e%,thu1G;&0ya;b#on,sotho;os,tv0;azakh1Fe4i-<>,o3uwait,yrgyz1F;rXsovo;=%g0Knya;a3&G;*16p2;c7nd6r4s3t+y,v[y coa/;le of m2(=;a3=1;n,q;],oJ;=1;aiTon3u_$y;du(s,g ko_;aB&m#y,h#a,ib(ltAre8u3;a6&n5%ea3y#a;! b`s3;au;sey;d=oupe,m,@*la;e3)da;ce,nl1;$;bUmb0;a7i6r3;#ce,.ch 3;gui#a,poly3;^s0;ji,nl1;lkl#dUroeU;a/ >m7cu6gypt,l s+v6_l1quato-+4-tr5/3thiop0;on0; gu%3;ea;ad3;[;.m$k,jibou5om%i?4r con3;go;!n C;>;aB.t(l af-c# Ah8o5roat0u4yprRzech3; 9];<,(?o;c4lo3m[Q_o b(zzaville,okG/a r04@ de ivoiL;mb0;osE;i3-/*sG;le,);republic;m3)Upe v&de,ym#A;bod0&o3;on;aGeDhut2o9r5u3;lg$0r3;k%a faso,*,undi;azil,i>sh 3u^i;virg%3; `3;l#ds;liv0)i5sn] #~h&zegoviHtswaHuvet3; `l1;#d;re;l3n8rmuG;$3gium,ize;us;h4_ladesh,r<d3;os;am4(3;%;as;fghaGlDmBn6r4u/r3z&<ij2;+0];g.>3m.0u<;);d[(,g5t3;$ct7igua #~b$bu3;da;o3uil3;la;&3;i?;b3g&0;#0;];ni3;/2;#",
  FirstName: "true¦:aRdys,eJfiel,holiIiHlGnBo9rialb,s6timus,y0;aHb4crad,dissac,e0rrSttU;r2s0;a0lQ;c,k;bua,dS;ag,leC;dOi0ok3;o0rk,xeI;cnarf,la;c0k0lrL;in;a1eirda,niuq,o0wahsal;irIv1;g1rik,v0;ed;er,rom;em,ladnC;ak,dFexe8ttDva;hs;duj,i3l2mi1n0;er,neye4;aj,x9;eirbag,hukolem;f2j,lra1m0ssej;aj,maj;hc;la;cul,e4ian3nim,r2t0yli;anih,tayn0;ek;d2ika;am;hs,rd0;na",
  WeekDay: "true¦fri2mon2s1t0wednesd3;hurs1ues1;aturd1und1;!d0;ay0;!s",
  Month: "true¦dec0february,july,nov0octo1sept0;em0;ber",
  Date: "true¦ago,on4som4t1week0yesterd5; end,ends;mr1o0;d2morrow;!w;ed0;ay",
  Duration: "true¦centurAd8h7m5q4se3w1y0;ear8r8;eek0k7;!end,s;ason,c5;tr,uarter;i0onth3;llisecond2nute2;our1r1;ay0ecade0;!s;ies,y",
  FemaleName: "true¦!1:#$%&()*+-./<=>?@[]^_`~:an,el,na,in,en,ri,ie,is,le,da,et,ma,ya,ra,on,la,sa,ia,er,ne,yn,ey;0:J7;1:JB;2:IJ;3:IK;4:J1;5:IO;6:JS;7:JO;8:HB;9:JK;A:H4;B:I2;C:IT;D:JH;E:IX;F:BA;G:I4;aGTbFLcDRdD0eBMfB4gADh9Ti9Gj8Dk7Cl5Wm48n3Lo3Hp33qu32r29s15t0Eu0Cv02wVxiTyOzH;aLeI&eb,oHsof3;e3Sf3@,>;h2iKlI%,`H;ab,ep;.,<;.,h2iH>;%b;aKeJ&g,olB7uIvH;/8?DP;i0%;-0s(3;$,gmur,n,r&,s8W;aoHme0nyi;mei,y#;aM(dDZhiDGiH;d$e9lJnH;if48niHo0;e,f47;a,h$mi0lH<;a,ow;ka0nB;aNeKiHu[5;ck84kIl8o-AviH;#F(J4;ky,to)BK;.,l<,rHs0;a,nH?ica;a,ice;-H_sH9;nILrH;i1y;g9rHs6xue;su5te;aYeUhRiNoLrIuHy2;i,@;acJ3iHudy;c3%,sH;hFta;nHr0F;iF=;aJff#y,nHs6;a,gtiH;ng;!nFS>;aIeHo<si0;a,l<,o8Ares1;l3ndolw/hu;g#,o88rIssH;!a,*;eHi,)7;[,za;bOlMmKnIrHs6t]0wa0;a60`;iH=;a,ka,s6;arFe2iHm77>;!ka;a,iH;a,t6;at6it6;a0Ecar-tt,e0AhWiSkye,_za0oQ),tNuIyH;bil,lvi1;ha,<=h,niAsIzH;#3N/8*,y;#Hi7;!a,e,nH;aCe;aIeH;f#4l5Dph#6E;cI5r5;b3fiAAm0LnHphi1;d2],ja,=;^2lJm?1nIobh#,tH;a,i;dy;l&,v3;aMeIirHo0)sti,y5;a,lDM;ba,e0i5lJrH;iHr6Jyl;!d#,fa;],lDZ;hd,iMki2nJrIu0w0yH;@,<,%;i,-9?,r?,`;aI.,],nH?;a,?;!=;k6mH;!aa;lJrItayesh,vH;.,&j;e0ife;(1i0<;#vi,bLd5Ohar,iBkKlJmInd2rHs6v#%C;aCi0;#t6i2;lDO<,ome;ee0&eh,u2;&1)0;a05eZhXiUoHuthDM;bScRghQl8LnPsJwIxH;#B3*,y;#,e0;aIeH*,lD;#n7ll1<rDGtA;!lHnn1;iH`;e,nH;a,dF;.,i,%;ayyeh;h$67io;b&,^A`;a,cIkH<s,nFta,=;ki,o;h8Xki;ea,i#n?,oH;.,n1P;#0bJemFgi0iInHta,y0;a8Bee;h#eh,%;a,eH;cHkaC;a,ca;bi0chIe,i0mo0nHqu$,y0;di,];a$,$HiB;!e,-;e(4]0;aPeOhMiLoJrHute);iHud(ce;scil3L=mvaB;lHrt3;i0ly;a,paluk;ilome0oebe,ylH;+,l+;ggy,n$ope,r5t2;ige,m0VnKo5rvati,tIulH;a,/8&1;)cHt4T;a,e,];do2i07;ctav3dIfD3+6k[0lHphD3umou,yunbi-g;a,ga,iv3;eHval;l3t8;aWeUiMoIurHy5;!ay,ul;a,eJor,rIuH;f,r;aCeE<;ll1mi;aNcLha)ka,kK@J%,sHta,vi;#Hha;ur;!y;a,iDZki;hoGk9YolH;a,e4P;!mh;hir,lH%,)s[,sreE;!a,+a,lBV;asuMdLh3i<,l5nKomi7rges,tH;aHhal4;lHs6;i1=;cy,/8;e9iF0=;nnguaq;a0Ack(z4e02iMoJ)g%y#i,u)$,yH;a,rH;a,iOlN%,tG;bi0i2llBJnH;a,iH;ca,ka,que;a,cUdo),kaTlOmi,nMrItzi,yH;ar;aJiIlH;#de;am;!l,nB;dy,eHh,n4;nhGrva;aKdJe0ica,lH;iHy;c(t,e;red;!gros;!e5;ae5hH;ae5$3Z;ag#,gNi,lKrH;edith,iIjem,?,yH;em,l;em,s[;#4iHl+a;nHsCJ;a,.;!#,h#;b09cASd07e,g05ha,i04ja,l02n00rLsoumeh,tKuIv+,xBKyHz4;b$l,>,soun;d7rH;a,eE;h8Gild1t4;a,cUgQiKjor4l7Un4s6tJwa,yH;!aHb/h,ja9lou;m,nBL;a,ha,&1;!aJb$,eIja,lD%,sHtza;!a,ol,[;!l1D;!h,mInH;!a,e,n1;!awit,i;arJeI*,oHr48ue)8;!t;!ry;/46i3B;$4Xi7Cy;dH?,ue5;akr#Ay;ak,(,iHlory;a,ka,nB;a,re,s4te;.Hg4;!l3E;alDd4$Hge,+?,?0;ei9&1`;$,-;a0Ne0CiXoQuLyH;d3@,nH;!a,dIe2OnHs~;!a,e2N;a,s~;#n,cJ$0P+1lI%,pHz;e,iA;a,u,wa;iHy;a0Se,ja,l2NnB;+,l1UrItt1LuHv$4;$5+1;aKeIi7%,rH;aADi7;lHn1tA;ei;!&1;aTbb9HdSepa,lNnKsJvIzH;!a,b/h,/8z4;!];a,/8;!a,dH;a,sHy;ay,~,i,y;a,iJja,lH;iHy;aA8e;!aH;!nF;],=;!nH;!a,_;aP.,e0iNjY@,nMoKsJtHx93y5;iHt4;c3t3;edi,lCO;@,nH>;a,*,o2;a,or1;a,gh,@H;!ni;!h,nH;a,d2e,n5V;cOd?9DiNkes6mija,%,rMtJurIvHxmi,y5;^n1&3;a,e5A*,`;as6iIoH;n=,=;fa,s6;a,+A9;a,@;~,*,y;a04eZhXiO-a,oNrJyH;lH>;a,ee,*;+tHy6I;a,(,iIyH;!%;!e,n5F;nul,),urt_y;aO^N-y,mJrHzzy;a,stH;(,&;!b^lIm^nH;aq;eHi,y;e,y;a,stE;!%,>;aHei2?gordzol;dij1w5;$7UiKjsi,lJnIrH;a,i,);d2%,za;~,i,lBLs4y;>,s6;biAc~,d]tou,ede,iSlQmPn=ku<),rNss6NtKviAyH;!e,lH;a,eH;e,igh;!a6HeIhHi4TlD)0y;ar8H^8H*,-ErBAy;!l`8O)0;a,(,iHl5Xoli0`;!<,nFs[;a5il1;eigh,i,lH;e,*;a,tl6O;a0AeZiWoOuH;#MdLlHst88;es,iH;a8NeHs[;!n9tH;!a,te;e5Mith,y;a,iA;!#Nc$DdM$Gh#7V-Lni,sIva0yH;a,ce;eH*;fHlDph7Y;a,&1;(,n1;i7y;!a,e,n45;lHng;!i#,lH;!i#;#N-0nKrJsH;ica,sH;!e,ica;i,);!a,$Gif^,nH;a,/8iHy;!e,f^;a,eJiInH;a,eIiH;e,n1;!t8;cM.,mi,nIque4Ysm&Fv*2y9zH;m&7;a7eIiH;ce,e,n1s;!lHs[,t0F;e,-;&Ik6HlDqu$H;&1`;.,ta;.,lRmPnOo0rNsIvaHwo0zaro;!a0lu,%;aJiI@Hob$;!nde;do2;b$Hdo2;!a,e,l3B;ati,(1i0<;di2es,g)d,ji;a9$BogH;(1;a,e9iHo0se;a0%;aSeOiJoHus[,=c&th;.,ll4rt(se,snH;a,i=;lI<H;);aIdH@I;a,egard;ry;ath^,iJlIn)/Armi9sH;[,t^;(2Uga,mi;di;biba,i-y,lNnMrJsItHwa,y-y;ice,t4;%a,ti;iHm?y,)53;/H;!te;aC%C;a,~,l4;a02eWiRlPoNrKunJwH;(H`/h;!dolD;ay,$;ac*I/H+$B;a,chE;!@;ld1CogooH;sh;adys,(Hor3`+;a,.,%;aKgi,lI%,ov8Es$Hta;a,e,-;.,liH;#;!n0;mLnJorgIrH;ald5Si,m3Etrud7;/8i4X;a,eH%;s+,v*ve;<;bI-,mHrn/,yG;a@t,i5;iI)$H;a,l1;!ja;aTeQiPlorOoz3rH;#JeIiH;.,eB;.,ja;!cH;esIiHo+e;n1sca;!ca;a,(c3;(,o0;lIn0rnH;#B;ec3ic3;jr,nArKtHy7;emIiH<,ou<A;ha,<,n;eh;ah,iB>h,za0;cr&,d0Revi,i0Pk0Ol07mXnid,rUsOtNuMvHwa;aK$IiH;!e,ta;&F`;!a;!ng$4V;g(i1nice;h$,i(9ta;mLp^#KtH;eIhHr$5;^;l31r7;za;a,e>lB;iH<,_4L`;cHka,n;a,ka;aPeNiKmH;aHe21*,y;!li9nuH;$G;lHn1;e7iHy;a,e,ja;lH>ld;.,y;!nue5;aWeUiNlM<,no2oKsJvH;a,iH;%,>;a,*;iHuiH;se;a,(,*,y;a0c3.,e,f,nMsJzaH;!b/HveA;e,h;aHe,ka;!beH;th;!a,or;#or,nH;!a,i;!&1%;ate1Rta;-Es6;vi;eIiH%,wi0;e,th;l,n;aYeMh3iLj(eKoH;lores,m&ique,n3FrHtt4;a,eE+,@,othHthy;ea,y;ba;#09%C?9=;#QbPde,eOiMlJm/r3nHsiree;a,iH;ce,se;a,iI@,orHphi9;es,+;a,@h;dHrdH;re;!dee,%;!b2Fo>C>C;a,d2nH;!a,e;hl3i0@l,mNnLphn1rIvi1WyH;-,%;a,by,cI],lH;a,(1;~,*;a,/8iH;!ca,$1Aka,z;arH];+;a0Re0Nh04i02lUoJ)stI`H;di,th3;al,i0;lPnMrIurH;tn1D;aJd2OiHn2O)9;!nH;a,e,n1;!l4;cepci?,n4sH;t#Hu$o;ce,za;eH-E;(,t8;aJeoIotH;ilde;!pat2;ir7rJudH;/8iH;a,_;a,e,iH;ce,sZ;a2^2ndH;i,y;aReNloe,rH;+JyH;stH;al;sy,tH;a1S(,iHy;#1e,n1;deJlseIrH;!i7yl;a,y;li9;nMrH;+KlImH;ai9;a,eHot8;n1t8;![;d2$GtH;al,$G;cIlH;es8i47;$3ilH;e,],y;itlYlXmilWndVrMsKtHy5;aIeIhH)0;^1I-ErDy;)0;a38sH;a37*;a,iOlLmeJolIrH;*,ol;!e,&1`;lHn;!a,@;a,eI*,otHy;a,ta;_,y;%,s[;ace,ice;a,e,l1;+Al4;&,`;a0Ke02iZlXoUrH;#di7eRiJoIyH;#0nn;nwDoke;#3HdgMgiLtH;_y,tH;!aInH;~,i,y;ny;d,t8;/H;!t7;#0e,nH;.,%;bbi7g@rIlo07nH;iAn4;ka;#cHythe;a,he;#ca,lja0nHs<h;iAtH;ou;aWcVl&UniArPssOtJu@CvH;!^lH;~,y;hJsy,tH;e,iHy7;e,%;!#H;*,y;!*;nItHyl;ha,*;adIiH;ce;/8i9;ay,.;ca,ky;!t)H;ce,z;rbJ=H;rmH;aa;a2o2>;a2Ub2Od25g21i1Sj5l18m0Zn0Boi,r06sWtVuPvOwa,yIzH;>,u0;aKes6gJlIn,seH;!l;&;un;!nH;a,%;a,i2K;drLguJrIsteH;ja;$3;stH;&1;a,~,i,y;aahua,he0;hIi=,ja,miAsil,trH;id;aMlI>qHt?;at;eIi7yH;!n;e,iHy;gh;!nH;ti;iJ-Io6piA;ta;(,n1t8;aH$G;!n1J;a01dje5eZgViTjRnKohito,toH=;&/8nH;$5];te;!aKeIiHmJ;e,ka;!mHtt7;ar4;!b$IliHmU;[;!l1;a,$iH;ca;ka,sHta;a,[;$H*;a,iH;a,ca,n1qH;ue;!tH;a,te;!bImHstasiM=;ar3;$;aLb^K$iJiHy;e,l3%H;!ta;a,ja;!ly;hGiIl3nB;.;a,>;-;aWba,ePiMlKthJyH;a,c3sH;a,?,[;ea;iHys?;e,s?;a,cIn1sHza;a,e,ha,?,[;e,],ja;c3+6jaKk[K%,sJxH;aH];!nd2;],[H;nd2;>;];i0nIyH;ah,%;a,+,%Coud;@;c6.,-EmNnLsH;haClH;&HyY;g,n;!h;a,o,slH;~;ee;(;at6g4nIusH;ti0;es;*;aWdiT$MrH;eJiH;#M(H;a,e,_;#0;%;!aLeKiIyH;nn;a,n1;a,e;!_;!iH;de;e,lDsH;?;`;!lH;i9`;_;aKbIiHrL;!e,gaK;~,i7y;!e;gaH;il;dKliyJ>dhIs6;ha;=;ah;a,=",
  Honorific: "true¦director1field marsh2lieutenant1rear0sergeant major,vice0; admir1; gener0;al",
  "Adj|Gerund": "true¦:!1:#$%&()*+-./<=>?@[:er,ts,ra,uo,ir,ar,it,xe,la,ps,ed,re,lf,ht,us,im,ob;0:3B;1:32;2:3F;3:3J;gni4;b3Ic3Ed2Og2Gh2Ak24l1Rm1Kn1Cogt&,p1Ar0Ws0MtSuRvLwoKxIy9z4;ama,e#f,i4n5;g<2-5n4<msem;oga;rom0t4;iv#,nat;aBf6l5nap0Donna,r4zz3;av,t;l),t&;i4s*as;r5t4;)g,sym;r4tcele;et,oh;c0p;at,e4;lp<p,v;!=,rg;a8i7lov#,o6r4;a$,e4;nnu,s0;l,m;ec0l,r>;r,sefil;g(tXniCs2;aKcIeHfiGhgil0iFlEnDpmet,roCs6t4ub(B;es4if,uc;ffo,pu;a7#6i5u4;ah+,gs3rt;wt,+;!etQ%;l,r4;tn1;fm1pp?;ess3ioppas3uad;em,?L;c+,vK;lpu,rd;kcoryks,pm1v(;a4i=n1;r2F+;cixotFdCg*@,iBlumi$,nAoZr7t5v*4;om,pac;i4sav0;lib0rri;alih+,e5g,o4$urf;givAprocA;le8.a+;evuj#,@ulli;l@uh,ruf7;@*6om4;mo4;cca;ni;a#cCiAo8s5u4;fn1ma;)%bme,#4@;p4$3;!/;lc,p4;mi,po;-tiv#,morp4rpr?,urb;!m1;/,ni;aFe9i6[,ri$,u4;d2l-,ssaKt4;am,run;.4t;a,n4;i,oc;d7gga$,tta6wo4;=,p4;me,r16;=;li0Cna4;em;c,d,/2lg,o4;r,s;eews,ols,p4;alr0Z(g;aeAe6gi#,i4nuW<cn1;am#,f/4hs,lc0;!#;dda6t4vil2;a#Jhgi4%ehs3;rf;m,s;l,m0;a8l7o5%4;hc,-,s3wt%eh;c4[;eb,>07;ac,ehwr0M;e4=;lg,$;aeFbCeuLfBgg[,iAk%.,l5pp(c,t4w).,zzZ;%Gsub,tesnu;)>2e7i5or4;!tn1;fluf,hc,r4w;>;pm1t,uFws;av#p,ms,[;fab,i6;a2m4&5;),e4um;rt;h,ppa,vP;a6c5(4ovorp;$;al,ohs;#bdn&5os,t>ae4;rb;rg;c6s4toos;ad,#fHin4ur;otLup;a,e#cs,(2%rXt4&t;ef,i4;web;a8gal,n6r4;e4?;me;a4el-4ulp;hc;g2m5r4;!&c2;ad;aRdQeN(rMlKn7o5%w4;#;be4lpF;rof;aBe9i7o.#r1&4;f,rr5t4;sa;?;b4lb;!lleF;f4m,p;fo;m6p5$t4;&;+;/,m1;oc;eiy,of4;nu;evo;ce5e4;.;rp;ub;el,f,rg0;/;*2n4<ip;etnes,u4;[;ne;m7r4;osba,u4;$3;id;un",
  Comparable: "true¦:!1:#$%&()*+-./<=>?@[]:rg,ae,ar,ir,ol,ra,os,ee,il,er,ts,us,oo,ah,as,iw,lb,uo;0:3Q;b3Wcitnamor,d3Ce25f22g1Zh1Uk1Pl1Am18n12p0Zr0Usso#,t0Hw0Dy1;a0Bc09d02e01f=g,hs,kcul,lKmInEpp>,rBs8t3v2xes,z1;oc,t&,zid;$h,=#,v?;aMf4l3nacs,r1sriht;$h,i1;d,lf;?,uaf;eh,(;$,e0Sion,o2u1;b,(;n,r;a2dwat,+l,gn1@,ruf,w;a,uh;cs,ew,w;az,i2n1ohp,up;iks,uf;%,h1t;s,w;aof,-s,=1;lg,r;bbin,dGeDgu,htr$,iCkciBl8nev$h,r6s4t1w(;hg&ps,ni?,s1;>g,o1;c,hg;!a1i#;em;$,u1;b,c;ems,i1oj;h1s;!c;rp,s;o,w;k-,m2n(,ta0v1;-,(;it,oh;$d,duc,ne&f,)woc;c&p,gac,#;a5dig,+#,it,n4=3r2u1wab;ag,oS;>,en,u0;[,m;.t,@;e1hs;h,r,/;i1n]b;!ps,uj;g,#;%,en,(1;!l1;aYe1;m,y;aBc&0e8f7hgi6n2oh,)Xs1;av,iom;a1egell0Uia7;drev,i2ng.p,s$lp,tis1;eh;g,ll&b;%0ls,rb,t;i3*;e2i1;uq;ws;e1lf;n,#;a4e1=p;dne2ppad,ttib,ve1;lc;ls;e1Zf,gluv;a2+1m-,)EsiI;d,/;ehc;e4ia3mel*,o2re/1uf;!$;mmoc,*;lp,v;dd<,e1;k,#;i1odn%;ls,#;a8eu7i5l1;a3i1uf;!r1;hs;ms,t;aHl,uqna1ve;rt;rc;.6i2mro1yY;f,n;c2tn1;a/b<,esse;e1ifrep<,nanif,*;ps;!r<;$w,c3+2n1)0;ip,urd;ls,m;a[,i1;ht,s,uq;g3s1;%b,e1rZ;rf;ih,]1;r,t;ib,n1;o1]y;l,r0;a2f1;i0ub;ed;c03d02f?,gZ&+,lRmLnIpHrDs9t3u2v1;%b,ian;gav,[,rt;a4i2om.,u1;c,m;hw,l1;op;idemr1l,mit8;et7;@,ne3o2)1;oc;(;d,t;%,ev3id,*,u1;ces1p;ni;es;&;adnum,i1;unBv1;id;a5.txe,*1;dn3e1;u1wa;#;>;l,t;a0b6p5t1;b3n2t1;-;eg;<;mis,rup;+f,m1on;in,uh;n%1)l,uh;o,/;?;@,ur;in,r1;a2e1;if;cs;aIdo,eGiCl9n5r3]2w1;el;l,rp;>,i1<ba;ew;a3ik,o2]fo1;rp;f,[;[,#;ab,i2o1;!b,c;m,w;l3muh,p1;%,u0;/;*;gg1kc@,r;%;b,ed,lg,m,o1s;rb;-g,mu1;d,n",
  Adverb: "true¦:!1:#$%&()*: t,ni,na,lle,la,ra,ht;a0Nd0IeYfo Vg$Thcus,iroiretsopSk%lb#$op,&w,mRnOoMport ed,rGsEt8wo7y0;aw5daer(,l0rev;et3l1mod%r,no0tcerid,wen;!#R;a0uf;er,tot;amitlu,i$fY;a,yZ;h7nD;ah3hgirtuo,ib y$t,olJ)pa,s1u0;b3oba#suj;ae00eb#a,om0row#a,uj;#a,(;t0w2; l(;emit0%em on6pahMu*,yawZ;emG;af4e0;gnol C*2v0;e0oerom;!rof;ar,egotTrM; yb;ot,s0t A;!(;e1iaga0oos sa;! I;*,t9;aesuan da,odles; a;d%ts*iw#0kcD;on;sd)w1tr0;os;pu;byam,cGdisEg)ClAr3s0tiuq; 1iwekil,ruoc 0sam ne;fo;rep;om2u0;j 0sF;ed;! 2re*r1y0;%;uf;ecno;ihw0pmaxe9;a,%em;l 0;ta;a,gno0;(;iwt,n0;e0o;h,&cxe )p;a2eed3oog0)wkcab; r0;of;ets0orba;$;d$k,&h",
  Conjunction: "true¦:dna,eSfiOgnisoppus,hLlit,neHoEr9s5t3wo2y1z0;oc,uc;bePlnoI;h,n;aht 0ey,on ro,sliSub;dedivorp,rBwS;a 0oc,ulp;hcum sa1noos0raf0tsuj; sa;! L;e1o0;!n;ht1ttam Lve0;neJoJreJwoh;eIie;ht,t0;! r0;edro D;h0ve;t1w 0;fi,wD; fi;cumsa8guoht0;! 0la;n2sa;! 0;e1n0sa;eve;re4;cnis w4li3mit eht yb,rofe2s0;ac 0iwrehto,uaceb;ni;b,reht;hw;on",
  Currency: "true¦$,aud,bQcOdJeurIfHgbp,hkd,iGjpy,kElDp8r7s3usd,x2y1z0¢,£,¥,ден,лв,руб,฿,₡,₨,€,₭,﷼;lotyQł;en,uanP;af,of;h0t5;e0il5;k0q0;elK;oubleJp,upeeJ;e2ound st0;er0;lingG;n0soF;ceEnies;empi7i7;n,r0wanzaCyatC;!onaBw;ls,nr;ori7ranc9;!os;en3i2kk,o0;b0ll2;ra5;me4n0rham4;ar3;e0ny;nt1;aht,itcoin0;!s",
  Determiner: "true¦aBboth,d9e6few,le5mu8neiDplenty,s4th2various,wh0;at0ich0;evC;a0e4is,ose;!t;everal,ome;!ast,s;a1l0very;!se;ch;e0u;!s;!n0;!o0y;th0;er",
  "Adj|Present": "true¦:eQgnPhtooms,kcOlNmLnIpmad,rGsserpFt4wo2y0;a0cnaf,rd,tpme;l,rts;l0rran;loh,s;ce8ew,hg6i5n4p1rohs,sa0;f,l;m1ur0;knab,rP;e6oW;eseViXulb;ciJefretnuM;i0uD;la,r;frep,lKpsus,r0;id,rI;xe;aeKe0uos;dnet,ttu,wol;ae0epo,iht,wo;l0m;!c;lac,r0;aw,if;lud,o9uof;auq,ils;orw;eHgniHkGlFmiErBs8t0vil;a0elpm5;cilper,d5gujn4lucitra,m3r0;ap4e1oba0;le;biled,dom;ixorppa,musn0;oc;es;o1uf0;ed,fid;lc;aps,u0;c0s,tam;es,sbo;rp;ap,buod,di;af;rf",
  "Person|Adj": "true¦b3du2earnest,frank,mi2r0san1woo1;an0ich,u1;dy;sty;ella,rown",
  Modal: "true¦:a5dluo4ll2nac,ot 5stel,t0;hg0na2sum;im,uo;a0iw;hs;c,hs,w;thguo",
  Verb: "true¦born,cannot,gonna,has,keep tabs,msg",
  "Person|Verb": "true¦b8ch7dr6foster,gra5ja9lan4ma2ni9ollie,p1rob,s0wade;kip,pike,t5ue;at,eg,ier2;ck,r0;k,shal;ce;ce,nt;ew;ase,u1;iff,l1ob,u0;ck;aze,ossom",
  "Person|Date": "true¦a2j0sep;an0une;!uary;p0ugust,v0;ril"
};
// node_modules/efrt/src/encoding.js
var BASE = 36;
var seq = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
var cache = seq.split("").reduce(function(h2, c2, i3) {
  h2[c2] = i3;
  return h2;
}, {});
var toAlphaCode = function(n2) {
  if (seq[n2] !== undefined) {
    return seq[n2];
  }
  let places = 1;
  let range = BASE;
  let s2 = "";
  for (;n2 >= range; n2 -= range, places++, range *= BASE) {}
  for (;places > 0; places--) {
    const d2 = n2 % BASE;
    s2 = String.fromCharCode((d2 < 10 ? 48 : 55) + d2) + s2;
    n2 = (n2 - d2) / BASE;
  }
  return s2;
};
var fromAlphaCode = function(s2) {
  if (cache[s2] !== undefined) {
    return cache[s2];
  }
  let n2 = 0;
  let places = 1;
  let range = BASE;
  let pow = 1;
  for (;places < s2.length; n2 += range, places++, range *= BASE) {}
  for (let i3 = s2.length - 1;i3 >= 0; i3--, pow *= BASE) {
    let d2 = s2.charCodeAt(i3) - 48;
    if (d2 > 10) {
      d2 -= 7;
    }
    n2 += d2 * pow;
  }
  return n2;
};
var encoding_default = {
  toAlphaCode,
  fromAlphaCode
};

// node_modules/efrt/src/unpack/symbols.js
var symbols = function(t3) {
  const reSymbol = /^([0-9A-Z]+):([0-9A-Z]+)$/;
  for (let i3 = 0;i3 < t3.nodes.length; i3++) {
    if (!t3.nodes[i3].includes(":")) {
      break;
    }
    const m = reSymbol.exec(t3.nodes[i3]);
    if (!m || m[0].length !== t3.nodes[i3].length || encoding_default.fromAlphaCode(m[1]) !== i3) {
      throw new SyntaxError("Invalid efrt packed data: symbol definition");
    }
    t3.syms.push(encoding_default.fromAlphaCode(m[2]));
  }
  t3.symCount = t3.syms.length;
  t3.nodes = t3.nodes.slice(t3.symCount);
  if (t3.nodes.length === 0 || t3.syms.some((index3) => !Number.isSafeInteger(index3) || index3 >= t3.nodes.length)) {
    throw new SyntaxError("Invalid efrt packed data: symbol target");
  }
};
var symbols_default = symbols;

// node_modules/efrt/src/unpack/escape.js
var unescapeLabel = function(text) {
  return text.replace(/\\([\s\S]|$)/g, (match2, char) => {
    if (char === "\\") {
      return "\\";
    }
    if (char >= "a" && char <= "j") {
      return String(char.charCodeAt(0) - 97);
    }
    throw new SyntaxError("Invalid efrt packed data: label escape");
  });
};
var escape_default = unescapeLabel;

// node_modules/efrt/src/unpack/dictionary.js
var dictionary = function(trie) {
  if (!trie.nodes[0].startsWith("!1:")) {
    return;
  }
  const header = trie.nodes.shift().split(":");
  const tokens = Array.from(header[1]);
  const fragments = (header[2] || "").split(",");
  if (header.length !== 3 || tokens.length === 0 || tokens.length !== fragments.length || new Set(tokens).size !== tokens.length || trie.nodes.length === 0 || tokens.some((token) => token.length !== 1 || token.charCodeAt(0) < 33 || token.charCodeAt(0) > 126 || /[A-Za-z0-9,;!:|]/.test(token) || trie.versioned && token === "\\") || fragments.some((text) => !text || /[A-Z0-9,;!:|¦]/.test(text))) {
    throw new SyntaxError("Invalid efrt packed data: fragment dictionary");
  }
  trie.dictionary = Object.create(null);
  for (let i3 = 0;i3 < tokens.length; i3++) {
    trie.dictionary[tokens[i3]] = trie.versioned ? escape_default(fragments[i3]) : fragments[i3];
  }
};
var dictionary_default = dictionary;

// node_modules/efrt/src/unpack/traverse.js
var indexFromRef = function(trie, ref, index3) {
  const dnode = encoding_default.fromAlphaCode(ref);
  const target = dnode < trie.symCount ? trie.syms[dnode] : index3 + dnode + 1 - trie.symCount;
  if (!Number.isSafeInteger(target) || target <= index3 || target >= trie.nodes.length) {
    throw new SyntaxError("Invalid efrt packed data: node reference");
  }
  return target;
};
var parseNodes = function(trie) {
  return trie.nodes.map((node, index3) => {
    if (node === "" && trie.nodes.length !== 1) {
      throw new SyntaxError("Invalid efrt packed data: empty node");
    }
    const terminal = node[0] === "!";
    const body = terminal ? node.slice(1) : node;
    const edges = [];
    const token = /([^A-Z0-9,;!:|¦]+)([A-Z0-9]+|,|$)/y;
    for (let offset2 = 0;offset2 < body.length; offset2 = token.lastIndex) {
      const match2 = token.exec(body);
      if (!match2 || match2.index !== offset2 || match2[2] === "," && token.lastIndex === body.length) {
        throw new SyntaxError("Invalid efrt packed data: node syntax");
      }
      const ref = match2[2];
      const label = trie.versioned ? escape_default(match2[1]) : match2[1];
      const text = trie.dictionary ? Array.from(label, (char) => trie.dictionary[char] || char).join("") : label;
      edges.push({
        text,
        target: ref === "" || ref === "," ? -1 : indexFromRef(trie, ref, index3)
      });
    }
    return { terminal, edges };
  });
};
var toArray = function(trie) {
  const nodes = parseNodes(trie);
  const all = [];
  const stack = [{ index: 0, pref: "", edge: -1 }];
  for (;stack.length > 0; ) {
    const frame = stack[stack.length - 1];
    const node = nodes[frame.index];
    if (frame.edge === -1) {
      if (node.terminal) {
        all.push(frame.pref);
      }
      frame.edge = 0;
    }
    if (frame.edge === node.edges.length) {
      stack.pop();
      continue;
    }
    const edge = node.edges[frame.edge++];
    const word = frame.pref + edge.text;
    if (edge.target === -1) {
      all.push(word);
    } else {
      stack.push({ index: edge.target, pref: word, edge: -1 });
    }
  }
  return all;
};
var unpack = function(str, versioned = false) {
  const trie = {
    nodes: str.split(";"),
    syms: [],
    symCount: 0,
    versioned
  };
  dictionary_default(trie);
  if (str.match(":")) {
    symbols_default(trie);
  }
  return toArray(trie);
};
var traverse_default = unpack;

// node_modules/efrt/src/unpack/index.js
var unpack2 = function(str) {
  if (str === "" || str === null || str === undefined) {
    return {};
  }
  if (typeof str !== "string") {
    throw new TypeError("efrt unpack expects a string");
  }
  const obj = str.split("|").reduce((h2, s2) => {
    const arr = s2.split("¦");
    if (arr.length !== 2 || Object.prototype.hasOwnProperty.call(h2, arr[0])) {
      throw new SyntaxError("Invalid efrt packed data: category separator or duplicate category");
    }
    h2[arr[0]] = arr[1];
    return h2;
  }, Object.create(null));
  const all = {};
  Object.keys(obj).forEach(function(cat) {
    let data = obj[cat];
    const versioned = data.startsWith("!2;");
    if (versioned) {
      data = data.slice(3);
      if (!data || data === ":") {
        throw new SyntaxError("Invalid efrt packed data: missing versioned trie");
      }
    }
    const reversed = data[0] === ":";
    const arr = traverse_default(reversed ? data.slice(1) : data, versioned);
    if (cat === "true") {
      cat = true;
    }
    for (let i3 = 0;i3 < arr.length; i3++) {
      const k2 = reversed ? Array.from(arr[i3]).reverse().join("") : arr[i3];
      if (Object.prototype.hasOwnProperty.call(all, k2)) {
        if (Array.isArray(all[k2]) === false) {
          if (all[k2] !== cat) {
            all[k2] = [all[k2], cat];
          }
        } else if (!all[k2].includes(cat)) {
          all[k2].push(cat);
        }
      } else {
        Object.defineProperty(all, k2, {
          value: cat,
          writable: true,
          enumerable: true,
          configurable: true
        });
      }
    }
  });
  return all;
};
var unpack_default = unpack2;
// node_modules/compromise/src/2-two/preTagger/tagSet/_lib.js
var NN = "Noun";
var NNs = "Singular";
var NNS = "Plural";
var NNP = "ProperNoun";
var PRP = "Pronoun";
var Poss = "Possessive";
var JJ = "Adjective";
var JJR = "Comparative";
var JJS = "Superlative";
var RB = "Adverb";
var Det = "Determiner";
var V = "Verb";
var VB = "Infinitive";
var VBD = "PastTense";
var VBG = "Gerund";
var VBN = "Participle";
var Pres = "PresentTense";
var Fut = "FutureTense";
var Cop = "Copula";
var MD = "Modal";
var PhrasalVerb = "PhrasalVerb";
var Conj = "Conjunction";
var IN = "Preposition";
var Expression = "Expression";
var QuestionWord = "QuestionWord";
var Person = "Person";
var Place = "Place";
var Organization = "Organization";
var FirstName = "FirstName";
var LastName = "LastName";
var MaleName = "MaleName";
var FemaleName = "FemaleName";
var Actor = "Actor";
var Uncountable = "Uncountable";
var SportsTeam = "SportsTeam";
var Country = "Country";
var City = "City";
var Region = "Region";
var Unit = "Unit";
var Value = "Value";
var Cardinal = "Cardinal";
var Ordinal = "Ordinal";
var TextValue = "TextValue";
var NumericValue = "NumericValue";
var RomanNumeral = "RomanNumeral";
var Fraction = "Fraction";
var Date = "Date";
var WeekDay = "WeekDay";
var Year = "Year";
var FinancialQuarter = "FinancialQuarter";
var Season = "Season";
var Time = "Time";
var Timezone = "Timezone";
var Connector = "Connector";
var Abbreviation = "Abbreviation";
var Acronym = "Acronym";
var HashTag = "HashTag";
var AtMention = "AtMention";
var Emoji = "Emoji";
var Emoticon = "Emoticon";
var SlashedTerm = "SlashedTerm";
var Email = "Email";
var PhoneNumber = "PhoneNumber";
var Url = "Url";

// node_modules/compromise/src/2-two/preTagger/model/lexicon/misc.js
var prp = [Poss, PRP];
var misc = {
  "20th century fox": Organization,
  "7 eleven": Organization,
  "motel 6": Organization,
  "23andme": Organization,
  "4chan": Organization,
  "yahoo!": Organization,
  u2: Organization,
  g8: Organization,
  vh1: Organization,
  "76ers": SportsTeam,
  "49ers": SportsTeam,
  q1: Date,
  q2: Date,
  q3: Date,
  q4: Date,
  km2: Unit,
  m2: Unit,
  dm2: Unit,
  cm2: Unit,
  mm2: Unit,
  mile2: Unit,
  in2: Unit,
  yd2: Unit,
  ft2: Unit,
  m3: Unit,
  dm3: Unit,
  cm3: Unit,
  in3: Unit,
  ft3: Unit,
  yd3: Unit,
  "at&t": Organization,
  "black & decker": Organization,
  "h & m": Organization,
  "johnson & johnson": Organization,
  "procter & gamble": Organization,
  "ben & jerry's": Organization,
  "&": Conj,
  was: [Cop, VBD],
  is: [Cop, Pres],
  are: [Cop, Pres],
  am: [Cop, Pres],
  were: [Cop, VBD],
  her: prp,
  his: prp,
  hers: prp,
  their: prp,
  theirs: prp,
  your: prp,
  vs: [Conj, Abbreviation],
  closer: JJR,
  closest: JJS,
  may: MD,
  babysat: VBD,
  blew: VBD,
  drank: VBD,
  drove: VBD,
  forgave: VBD,
  skiied: VBD,
  stung: VBD,
  swam: VBD,
  swung: VBD,
  guaranteed: VBD,
  nears: Pres,
  nearing: VBG,
  neared: VBD
};
var misc_default2 = misc;

// node_modules/compromise/src/2-two/preTagger/model/lexicon/frozenLex.js
var shared = {
  "excuse me": Expression,
  "financial times": Organization,
  "guns n roses": Organization,
  "la z boy": Organization,
  "labour party": Organization,
  "new kids on the block": Organization,
  "new york times": Organization,
  "the guess who": Organization,
  "thin lizzy": Organization,
  "prime minister": Actor,
  "free market": NNs,
  "lay up": NNs,
  "spin off": NNs,
  "appeal court": Uncountable,
  "cold war": Uncountable,
  "gene pool": Uncountable,
  "machine learning": Uncountable,
  "nail polish": Uncountable,
  "time off": Uncountable,
  "take part": VB,
  "bill gates": Person,
  "doctor who": Person,
  "he man": Person,
  "iron man": Person,
  "kid cudi": Person,
  "run dmc": Person,
  "rush limbaugh": Person,
  "snow white": Person,
  "tiger woods": Person,
  "brand new": JJ,
  "en route": JJ,
  "left wing": JJ,
  "off guard": JJ,
  "on board": JJ,
  "part time": JJ,
  "right wing": JJ,
  "so called": JJ,
  "spot on": JJ,
  "straight forward": JJ,
  "super duper": JJ,
  "tip top": JJ,
  "top notch": JJ,
  "up to date": JJ,
  "win win": JJ,
  "brooklyn nets": SportsTeam,
  "chicago bears": SportsTeam,
  "houston astros": SportsTeam,
  "houston dynamo": SportsTeam,
  "houston rockets": SportsTeam,
  "houston texans": SportsTeam,
  "minnesota twins": SportsTeam,
  "orlando magic": SportsTeam,
  "san antonio spurs": SportsTeam,
  "san diego chargers": SportsTeam,
  "san diego padres": SportsTeam,
  "iron maiden": NNP,
  "isle of man": Country,
  "united states": Country,
  "united states of america": Country,
  "prince edward island": Region,
  "cedar breaks": Place,
  "cedar falls": Place,
  "point blank": RB,
  "tiny bit": RB,
  "by the time": Conj,
  "no matter": Conj
};
var frozenLex_default = {
  ...shared,
  "20th century fox": Organization,
  "7 eleven": Organization,
  "motel 6": Organization,
  "living room": NNs,
  "living rooms": NNS,
  "dr who": Person,
  "civil wars": NNS,
  "credit cards": NNS,
  "default rates": NNS,
  "free markets": NNS,
  "head starts": NNS,
  "home runs": NNS,
  "lay ups": NNS,
  "phone calls": NNS,
  "press releases": NNS,
  "record labels": NNS,
  "soft serves": NNS,
  "student loans": NNS,
  "tax returns": NNS,
  "tv shows": NNS,
  "video games": NNS,
  "took part": VBD,
  "takes part": Pres,
  "taking part": VBG,
  "taken part": VBN,
  "light bulb": NN,
  "rush hour": NN,
  "fluid ounce": Unit,
  "the rolling stones": Organization
};

// node_modules/compromise/src/2-two/preTagger/model/lexicon/emoticons.js
var emoticons_default = [
  ":(",
  ":)",
  ":P",
  ":p",
  ":O",
  ";(",
  ";)",
  ";P",
  ";p",
  ";O",
  ":3",
  ":|",
  ":/",
  ":\\",
  ":$",
  ":*",
  ":@",
  ":-(",
  ":-)",
  ":-P",
  ":-p",
  ":-O",
  ":-3",
  ":-|",
  ":-/",
  ":-\\",
  ":-$",
  ":-*",
  ":-@",
  ":^(",
  ":^)",
  ":^P",
  ":^p",
  ":^O",
  ":^3",
  ":^|",
  ":^/",
  ":^\\",
  ":^$",
  ":^*",
  ":^@",
  "):",
  "(:",
  "$:",
  "*:",
  ")-:",
  "(-:",
  "$-:",
  "*-:",
  ")^:",
  "(^:",
  "$^:",
  "*^:",
  "<3",
  "</3",
  "<\\3",
  "=("
];

// node_modules/compromise/src/2-two/preTagger/methods/transform/nouns/toPlural/_rules.js
var suffixes = {
  a: [
    [/(antenn|formul|nebul|vertebr|vit)a$/i, "$1ae"],
    [/ia$/i, "ia"]
  ],
  e: [
    [/(kn|l|w)ife$/i, "$1ives"],
    [/(hive)$/i, "$1s"],
    [/([ml])ouse$/i, "$1ice"],
    [/^([ml])ice$/i, "$1ice"]
  ],
  f: [
    [/^(dwar|handkerchie|hoo|scar|whar)f$/i, "$1ves"],
    [/^((?:ca|e|ha|(?:our|them|your)?se|she|wo)l|lea|loa|shea|thie)f$/i, "$1ves"]
  ],
  i: [[/(octop|vir)i$/i, "$1i"]],
  m: [[/([ti])um$/i, "$1a"]],
  n: [[/^(oxen)$/i, "$1"]],
  o: [[/(al|ad|at|er|et|ed)o$/i, "$1oes"]],
  s: [
    [/(ax|test)is$/i, "$1es"],
    [/(alias|status)$/i, "$1es"],
    [/sis$/i, "ses"],
    [/(bu)s$/i, "$1ses"],
    [/(sis)$/i, "ses"],
    [/^(?!talis|.*hu)(.*)man$/i, "$1men"],
    [/(octop|vir|radi|nucle|fung|cact|stimul)us$/i, "$1i"]
  ],
  x: [
    [/(matr|vert|ind|cort)(ix|ex)$/i, "$1ices"],
    [/^(ox)$/i, "$1en"]
  ],
  y: [[/([^aeiouy]|qu)y$/i, "$1ies"]],
  z: [[/(quiz)$/i, "$1zes"]]
};
var _rules_default = suffixes;

// node_modules/compromise/src/2-two/preTagger/methods/transform/nouns/toPlural/index.js
var addE = /([xsz]|ch|sh)$/;
var trySuffix = function(str) {
  const c2 = str[str.length - 1];
  if (Object.hasOwn(_rules_default, c2) === true) {
    for (let i3 = 0;i3 < _rules_default[c2].length; i3 += 1) {
      const reg = _rules_default[c2][i3][0];
      if (reg.test(str) === true) {
        return str.replace(reg, _rules_default[c2][i3][1]);
      }
    }
  }
  return null;
};
var pluralize = function(str = "", model4) {
  const { irregularPlurals, uncountable } = model4.two;
  if (Object.hasOwn(uncountable, str)) {
    return str;
  }
  if (Object.hasOwn(irregularPlurals, str)) {
    return irregularPlurals[str];
  }
  const plural = trySuffix(str);
  if (plural !== null) {
    return plural;
  }
  if (addE.test(str)) {
    return str + "es";
  }
  return str + "s";
};
var toPlural_default = pluralize;

// node_modules/compromise/src/2-two/preTagger/model/lexicon/index.js
var hasSwitch = /\|/;
var lexicon3 = { ...misc_default2 };
var switches = {};
var tmpModel = { two: { irregularPlurals: plurals_default, uncountable: {} } };
Object.keys(_data_default).forEach((tag) => {
  const wordsObj = unpack_default(_data_default[tag]);
  if (!hasSwitch.test(tag)) {
    Object.keys(wordsObj).forEach((w) => {
      lexicon3[w] = tag;
    });
    return;
  }
  Object.keys(wordsObj).forEach((w) => {
    switches[w] = tag;
    if (tag === "Noun|Verb") {
      const plural = toPlural_default(w, tmpModel);
      if (plural !== w || plurals_default[w] === w) {
        switches[plural] = "Plural|Verb";
      }
    }
  });
});
lexicon3.if = ["Conjunction", "Condition"];
emoticons_default.forEach((str) => lexicon3[str] = "Emoticon");
delete lexicon3[""];
delete lexicon3[null];
delete lexicon3[" "];

// node_modules/compromise/src/2-two/preTagger/model/clues/_noun.js
var n2 = "Singular";
var _noun_default = {
  beforeTags: {
    Determiner: n2,
    Possessive: n2,
    Acronym: n2,
    Noun: n2,
    Adjective: n2,
    PresentTense: n2,
    Gerund: n2,
    PastTense: n2,
    Infinitive: n2,
    Date: n2,
    Ordinal: n2,
    Demonym: n2
  },
  afterTags: {
    Value: n2,
    Modal: n2,
    Copula: n2,
    PresentTense: n2,
    PastTense: n2,
    Demonym: n2,
    Actor: n2
  },
  beforeWords: {
    the: n2,
    with: n2,
    without: n2,
    of: n2,
    for: n2,
    any: n2,
    all: n2,
    on: n2,
    cut: n2,
    cuts: n2,
    increase: n2,
    decrease: n2,
    raise: n2,
    drop: n2,
    save: n2,
    saved: n2,
    saves: n2,
    make: n2,
    makes: n2,
    made: n2,
    minus: n2,
    plus: n2,
    than: n2,
    another: n2,
    versus: n2,
    neither: n2,
    about: n2,
    favorite: n2,
    best: n2,
    daily: n2,
    weekly: n2,
    linear: n2,
    binary: n2,
    mobile: n2,
    lexical: n2,
    technical: n2,
    computer: n2,
    scientific: n2,
    security: n2,
    government: n2,
    popular: n2,
    formal: n2,
    no: n2,
    more: n2,
    one: n2,
    let: n2,
    her: n2,
    his: n2,
    their: n2,
    our: n2,
    sheer: n2,
    monthly: n2,
    yearly: n2,
    current: n2,
    previous: n2,
    upcoming: n2,
    last: n2,
    next: n2,
    main: n2,
    initial: n2,
    final: n2,
    beginning: n2,
    end: n2,
    top: n2,
    bottom: n2,
    future: n2,
    past: n2,
    major: n2,
    minor: n2,
    side: n2,
    central: n2,
    peripheral: n2,
    public: n2,
    private: n2
  },
  afterWords: {
    of: n2,
    system: n2,
    aid: n2,
    method: n2,
    utility: n2,
    tool: n2,
    reform: n2,
    therapy: n2,
    philosophy: n2,
    room: n2,
    authority: n2,
    says: n2,
    said: n2,
    wants: n2,
    wanted: n2,
    is: n2,
    did: n2,
    do: n2,
    can: n2,
    wise: n2
  }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/_verb.js
var v = "Infinitive";
var _verb_default = {
  beforeTags: {
    Modal: v,
    Adverb: v,
    Negative: v,
    Plural: v
  },
  afterTags: {
    Determiner: v,
    Adverb: v,
    Possessive: v,
    Reflexive: v,
    Preposition: v,
    Cardinal: v,
    Comparative: v,
    Superlative: v
  },
  beforeWords: {
    i: v,
    we: v,
    you: v,
    they: v,
    to: v,
    please: v,
    will: v,
    have: v,
    had: v,
    would: v,
    could: v,
    come: v,
    should: v,
    do: v,
    did: v,
    does: v,
    can: v,
    must: v,
    us: v,
    me: v,
    let: v,
    even: v,
    when: v,
    help: v,
    he: v,
    she: v,
    it: v,
    being: v,
    bi: v,
    co: v,
    contra: v,
    de: v,
    inter: v,
    intra: v,
    mis: v,
    pre: v,
    out: v,
    counter: v,
    nobody: v,
    somebody: v,
    anybody: v,
    everybody: v,
    now: v,
    go: v,
    said: v,
    says: v,
    say: v,
    who: v,
    what: v
  },
  afterWords: {
    the: v,
    me: v,
    you: v,
    him: v,
    us: v,
    her: v,
    his: v,
    them: v,
    they: v,
    it: v,
    himself: v,
    herself: v,
    itself: v,
    myself: v,
    ourselves: v,
    themselves: v,
    something: v,
    anything: v,
    a: v,
    an: v,
    up: v,
    down: v,
    by: v,
    out: v,
    off: v,
    under: v,
    what: v,
    all: v,
    to: v,
    because: v,
    although: v,
    how: v,
    otherwise: v,
    together: v,
    though: v,
    into: v,
    yet: v,
    more: v,
    here: v,
    there: v,
    away: v,
    now: v
  }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/actor-verb.js
var clue = {
  beforeTags: {
    ..._verb_default.beforeTags,
    ..._noun_default.beforeTags
  },
  afterTags: { ..._verb_default.afterTags, ..._noun_default.afterTags },
  beforeWords: { ..._verb_default.beforeWords, ..._noun_default.beforeWords },
  afterWords: { ..._verb_default.afterWords, ..._noun_default.afterWords }
};
var actor_verb_default = clue;

// node_modules/compromise/src/2-two/preTagger/model/clues/_adj.js
var jj = "Adjective";
var _adj_default = {
  beforeTags: {
    Determiner: jj,
    Possessive: jj,
    Hyphenated: jj
  },
  afterTags: {
    Adjective: jj
  },
  beforeWords: {
    seem: jj,
    seemed: jj,
    seems: jj,
    feel: jj,
    feels: jj,
    felt: jj,
    stay: jj,
    appear: jj,
    appears: jj,
    appeared: jj,
    also: jj,
    over: jj,
    under: jj,
    too: jj,
    it: jj,
    but: jj,
    still: jj,
    really: jj,
    quite: jj,
    well: jj,
    very: jj,
    truly: jj,
    how: jj,
    deeply: jj,
    hella: jj,
    profoundly: jj,
    extremely: jj,
    so: jj,
    badly: jj,
    mostly: jj,
    totally: jj,
    awfully: jj,
    rather: jj,
    nothing: jj,
    something: jj,
    anything: jj,
    not: jj,
    me: jj,
    is: jj,
    face: jj,
    faces: jj,
    faced: jj,
    look: jj,
    looks: jj,
    looked: jj,
    reveal: jj,
    reveals: jj,
    revealed: jj,
    sound: jj,
    sounded: jj,
    sounds: jj,
    remains: jj,
    remained: jj,
    prove: jj,
    proves: jj,
    proved: jj,
    becomes: jj,
    stays: jj,
    tastes: jj,
    taste: jj,
    smells: jj,
    smell: jj,
    gets: jj,
    grows: jj,
    as: jj,
    rings: jj,
    radiates: jj,
    conveys: jj,
    convey: jj,
    conveyed: jj,
    of: jj
  },
  afterWords: {
    too: jj,
    also: jj,
    or: jj,
    enough: jj,
    as: jj
  }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/_gerund.js
var g2 = "Gerund";
var _gerund_default = {
  beforeTags: {
    Adverb: g2,
    Connector: g2
  },
  afterTags: {
    Adverb: g2,
    Possessive: g2,
    Person: g2,
    Pronoun: g2,
    Determiner: g2,
    Copula: g2,
    Connector: g2,
    Comparative: g2
  },
  beforeWords: {
    been: g2,
    keep: g2,
    continue: g2,
    stop: g2,
    am: g2,
    be: g2,
    me: g2,
    began: g2,
    start: g2,
    starts: g2,
    started: g2,
    stops: g2,
    stopped: g2,
    help: g2,
    helps: g2,
    avoid: g2,
    avoids: g2,
    love: g2,
    loves: g2,
    loved: g2,
    hate: g2,
    hates: g2,
    hated: g2
  },
  afterWords: {
    you: g2,
    me: g2,
    her: g2,
    him: g2,
    his: g2,
    them: g2,
    their: g2,
    it: g2,
    this: g2,
    there: g2,
    on: g2,
    about: g2,
    for: g2,
    up: g2,
    down: g2
  }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/adj-gerund.js
var g3 = "Gerund";
var jj2 = "Adjective";
var clue2 = {
  beforeTags: {
    ..._adj_default.beforeTags,
    ..._gerund_default.beforeTags,
    Imperative: g3,
    Infinitive: jj2,
    Plural: g3
  },
  afterTags: {
    ..._adj_default.afterTags,
    ..._gerund_default.afterTags,
    Noun: jj2
  },
  beforeWords: {
    ..._adj_default.beforeWords,
    ..._gerund_default.beforeWords,
    is: jj2,
    are: g3,
    was: jj2,
    of: jj2,
    suggest: g3,
    suggests: g3,
    suggested: g3,
    recommend: g3,
    recommends: g3,
    recommended: g3,
    imagine: g3,
    imagines: g3,
    imagined: g3,
    consider: g3,
    considered: g3,
    considering: g3,
    resist: g3,
    resists: g3,
    resisted: g3,
    avoid: g3,
    avoided: g3,
    avoiding: g3,
    except: jj2,
    accept: jj2,
    assess: g3,
    explore: g3,
    fear: g3,
    fears: g3,
    appreciate: g3,
    question: g3,
    help: g3,
    embrace: g3,
    with: jj2
  },
  afterWords: {
    ..._adj_default.afterWords,
    ..._gerund_default.afterWords,
    to: g3,
    not: g3,
    the: g3
  }
};
var adj_gerund_default = clue2;

// node_modules/compromise/src/2-two/preTagger/model/clues/adj-noun.js
var misc2 = {
  beforeTags: {
    Determiner: undefined,
    Cardinal: "Noun",
    PhrasalVerb: "Adjective"
  },
  afterTags: {}
};
var clue3 = {
  beforeTags: { ..._adj_default.beforeTags, ..._noun_default.beforeTags, ...misc2.beforeTags },
  afterTags: { ..._adj_default.afterTags, ..._noun_default.afterTags, ...misc2.afterTags },
  beforeWords: {
    ..._adj_default.beforeWords,
    ..._noun_default.beforeWords,
    are: "Adjective",
    is: "Adjective",
    was: "Adjective",
    be: "Adjective",
    off: "Adjective",
    out: "Adjective"
  },
  afterWords: { ..._adj_default.afterWords, ..._noun_default.afterWords }
};
var adj_noun_default = clue3;

// node_modules/compromise/src/2-two/preTagger/model/clues/adj-past.js
var past = "PastTense";
var jj3 = "Adjective";
var adjPast = {
  beforeTags: {
    Adverb: past,
    Pronoun: past,
    ProperNoun: past,
    Auxiliary: past,
    Noun: past
  },
  afterTags: {
    Possessive: past,
    Pronoun: past,
    Determiner: past,
    Adverb: past,
    Comparative: past,
    Date: past,
    Gerund: past
  },
  beforeWords: {
    be: past,
    who: past,
    get: jj3,
    had: past,
    has: past,
    have: past,
    been: past,
    being: past,
    it: past,
    as: past,
    for: jj3,
    more: jj3,
    always: jj3
  },
  afterWords: {
    by: past,
    back: past,
    out: past,
    in: past,
    up: past,
    down: past,
    before: past,
    after: past,
    for: past,
    the: past,
    with: past,
    as: past,
    on: past,
    at: past,
    between: past,
    to: past,
    into: past,
    us: past,
    them: past,
    his: past,
    her: past,
    their: past,
    our: past,
    me: past,
    about: jj3
  }
};
var adj_past_default = {
  beforeTags: { ..._adj_default.beforeTags, ...adjPast.beforeTags },
  afterTags: { ..._adj_default.afterTags, ...adjPast.afterTags },
  beforeWords: { ..._adj_default.beforeWords, ...adjPast.beforeWords },
  afterWords: { ..._adj_default.afterWords, ...adjPast.afterWords }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/adj-present.js
var misc3 = {
  afterTags: {
    Noun: "Adjective",
    Conjunction: undefined
  }
};
var clue4 = {
  beforeTags: {
    ..._adj_default.beforeTags,
    ..._verb_default.beforeTags,
    Adverb: undefined,
    Negative: undefined
  },
  afterTags: { ..._adj_default.afterTags, ..._verb_default.afterTags, ...misc3.afterTags },
  beforeWords: {
    ..._adj_default.beforeWords,
    ..._verb_default.beforeWords,
    have: undefined,
    had: undefined,
    not: undefined,
    went: "Adjective",
    goes: "Adjective",
    got: "Adjective",
    be: "Adjective"
  },
  afterWords: {
    ..._adj_default.afterWords,
    ..._verb_default.afterWords,
    to: undefined,
    as: "Adjective"
  }
};
var adj_present_default = clue4;

// node_modules/compromise/src/2-two/preTagger/model/clues/noun-gerund.js
var misc4 = {
  beforeTags: {
    Copula: "Gerund",
    PastTense: "Gerund",
    PresentTense: "Gerund",
    Infinitive: "Gerund"
  },
  afterTags: {
    Value: "Gerund"
  },
  beforeWords: {
    are: "Gerund",
    were: "Gerund",
    be: "Gerund",
    no: "Gerund",
    without: "Gerund",
    you: "Gerund",
    we: "Gerund",
    they: "Gerund",
    he: "Gerund",
    she: "Gerund",
    us: "Gerund",
    them: "Gerund"
  },
  afterWords: {
    the: "Gerund",
    this: "Gerund",
    that: "Gerund",
    me: "Gerund",
    us: "Gerund",
    them: "Gerund"
  }
};
var clue5 = {
  beforeTags: { ..._gerund_default.beforeTags, ..._noun_default.beforeTags, ...misc4.beforeTags },
  afterTags: { ..._gerund_default.afterTags, ..._noun_default.afterTags, ...misc4.afterTags },
  beforeWords: { ..._gerund_default.beforeWords, ..._noun_default.beforeWords, ...misc4.beforeWords },
  afterWords: { ..._gerund_default.afterWords, ..._noun_default.afterWords, ...misc4.afterWords }
};
var noun_gerund_default = clue5;

// node_modules/compromise/src/2-two/preTagger/model/clues/noun-verb.js
var nn = "Singular";
var vb = "Infinitive";
var clue6 = {
  beforeTags: {
    ..._verb_default.beforeTags,
    ..._noun_default.beforeTags,
    Adjective: nn,
    Particle: nn
  },
  afterTags: {
    ..._verb_default.afterTags,
    ..._noun_default.afterTags,
    ProperNoun: vb,
    Gerund: vb,
    Adjective: vb,
    Copula: nn
  },
  beforeWords: {
    ..._verb_default.beforeWords,
    ..._noun_default.beforeWords,
    is: nn,
    was: nn,
    of: nn,
    have: null
  },
  afterWords: {
    ..._verb_default.afterWords,
    ..._noun_default.afterWords,
    instead: vb,
    about: vb,
    his: vb,
    her: vb,
    to: null,
    by: null,
    in: null
  }
};
var noun_verb_default = clue6;

// node_modules/compromise/src/2-two/preTagger/model/clues/_person.js
var p2 = "Person";
var _person_default = {
  beforeTags: {
    Honorific: p2,
    Person: p2
  },
  afterTags: {
    Person: p2,
    ProperNoun: p2,
    Verb: p2
  },
  ownTags: {
    ProperNoun: p2
  },
  beforeWords: {
    hi: p2,
    hey: p2,
    yo: p2,
    dear: p2,
    hello: p2
  },
  afterWords: {
    said: p2,
    says: p2,
    told: p2,
    tells: p2,
    feels: p2,
    felt: p2,
    seems: p2,
    thinks: p2,
    thought: p2,
    spends: p2,
    spendt: p2,
    plays: p2,
    played: p2,
    sing: p2,
    sang: p2,
    learn: p2,
    learned: p2,
    wants: p2,
    wanted: p2
  }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/person-date.js
var m = "Month";
var p3 = "Person";
var month = {
  beforeTags: {
    Date: m,
    Value: m
  },
  afterTags: {
    Date: m,
    Value: m
  },
  beforeWords: {
    by: m,
    in: m,
    on: m,
    during: m,
    after: m,
    before: m,
    between: m,
    until: m,
    til: m,
    sometime: m,
    of: m,
    this: m,
    next: m,
    last: m,
    previous: m,
    following: m,
    with: p3
  },
  afterWords: {
    sometime: m,
    in: m,
    of: m,
    until: m,
    the: m
  }
};
var person_date_default = {
  beforeTags: { ..._person_default.beforeTags, ...month.beforeTags },
  afterTags: { ..._person_default.afterTags, ...month.afterTags },
  beforeWords: { ..._person_default.beforeWords, ...month.beforeWords },
  afterWords: { ..._person_default.afterWords, ...month.afterWords }
};

// node_modules/compromise/src/2-two/preTagger/model/clues/person-noun.js
var clue7 = {
  beforeTags: { ..._noun_default.beforeTags, ..._person_default.beforeTags },
  afterTags: { ..._noun_default.afterTags, ..._person_default.afterTags },
  beforeWords: { ..._noun_default.beforeWords, ..._person_default.beforeWords, i: "Infinitive", we: "Infinitive" },
  afterWords: { ..._noun_default.afterWords, ..._person_default.afterWords }
};
var person_noun_default = clue7;

// node_modules/compromise/src/2-two/preTagger/model/clues/person-verb.js
var clues = {
  beforeTags: { ..._noun_default.beforeTags, ..._person_default.beforeTags, ..._verb_default.beforeTags },
  afterTags: { ..._noun_default.afterTags, ..._person_default.afterTags, ..._verb_default.afterTags },
  beforeWords: { ..._noun_default.beforeWords, ..._person_default.beforeWords, ..._verb_default.beforeWords },
  afterWords: { ..._noun_default.afterWords, ..._person_default.afterWords, ..._verb_default.afterWords }
};
var person_verb_default = clues;

// node_modules/compromise/src/2-two/preTagger/model/clues/person-place.js
var p4 = "Place";
var place = {
  beforeTags: {
    Place: p4
  },
  afterTags: {
    Place: p4,
    Abbreviation: p4
  },
  beforeWords: {
    in: p4,
    by: p4,
    near: p4,
    from: p4,
    to: p4
  },
  afterWords: {
    in: p4,
    by: p4,
    near: p4,
    from: p4,
    to: p4,
    government: p4,
    council: p4,
    region: p4,
    city: p4
  }
};
var clue8 = {
  beforeTags: { ...place.beforeTags, ..._person_default.beforeTags },
  afterTags: { ...place.afterTags, ..._person_default.afterTags },
  beforeWords: { ...place.beforeWords, ..._person_default.beforeWords },
  afterWords: { ...place.afterWords, ..._person_default.afterWords }
};
var person_place_default = clue8;

// node_modules/compromise/src/2-two/preTagger/model/clues/person-adj.js
var clues2 = {
  beforeTags: { ..._person_default.beforeTags, ..._adj_default.beforeTags },
  afterTags: { ..._person_default.afterTags, ..._adj_default.afterTags },
  beforeWords: { ..._person_default.beforeWords, ..._adj_default.beforeWords },
  afterWords: { ..._person_default.afterWords, ..._adj_default.afterWords }
};
var person_adj_default = clues2;

// node_modules/compromise/src/2-two/preTagger/model/clues/unit-noun.js
var un = "Unit";
var clues3 = {
  beforeTags: { Value: un },
  afterTags: {},
  beforeWords: {
    per: un,
    every: un,
    each: un,
    square: un,
    cubic: un,
    sq: un,
    metric: un
  },
  afterWords: {
    per: un,
    squared: un,
    cubed: un,
    long: un
  }
};
var unit_noun_default = clues3;

// node_modules/compromise/src/2-two/preTagger/model/clues/index.js
var clues4 = {
  "Actor|Verb": actor_verb_default,
  "Adj|Gerund": adj_gerund_default,
  "Adj|Noun": adj_noun_default,
  "Adj|Past": adj_past_default,
  "Adj|Present": adj_present_default,
  "Noun|Verb": noun_verb_default,
  "Noun|Gerund": noun_gerund_default,
  "Person|Noun": person_noun_default,
  "Person|Date": person_date_default,
  "Person|Verb": person_verb_default,
  "Person|Place": person_place_default,
  "Person|Adj": person_adj_default,
  "Unit|Noun": unit_noun_default
};
var copy = (obj, more) => {
  const res = Object.keys(obj).reduce((h2, k2) => {
    h2[k2] = obj[k2] === "Infinitive" ? "PresentTense" : "Plural";
    return h2;
  }, {});
  return Object.assign(res, more);
};
clues4["Plural|Verb"] = {
  beforeWords: copy(clues4["Noun|Verb"].beforeWords, {
    had: "Plural",
    have: "Plural"
  }),
  afterWords: copy(clues4["Noun|Verb"].afterWords, {
    his: "PresentTense",
    her: "PresentTense",
    its: "PresentTense",
    in: null,
    to: null,
    is: "PresentTense",
    by: "PresentTense"
  }),
  beforeTags: copy(clues4["Noun|Verb"].beforeTags, {
    Conjunction: "PresentTense",
    Noun: undefined,
    ProperNoun: "PresentTense"
  }),
  afterTags: copy(clues4["Noun|Verb"].afterTags, {
    Gerund: "Plural",
    Noun: "PresentTense",
    Value: "PresentTense"
  })
};
var clues_default = clues4;

// node_modules/compromise/src/2-two/preTagger/model/patterns/suffixes.js
var Adj = "Adjective";
var Inf = "Infinitive";
var Pres2 = "PresentTense";
var Sing = "Singular";
var Past = "PastTense";
var Avb = "Adverb";
var Plrl = "Plural";
var Actor2 = "Actor";
var Vb = "Verb";
var Noun = "Noun";
var Prop = "ProperNoun";
var Last = "LastName";
var Modal = "Modal";
var Place2 = "Place";
var Prt = "Participle";
var suffixes_default2 = [
  null,
  null,
  {
    ea: Sing,
    ia: Noun,
    ic: Adj,
    ly: Avb,
    "'n": Vb,
    "'t": Vb
  },
  {
    oed: Past,
    ued: Past,
    xed: Past,
    " so": Avb,
    "'ll": Modal,
    "'re": "Copula",
    azy: Adj,
    eer: Noun,
    end: Vb,
    ped: Past,
    ffy: Adj,
    ify: Inf,
    ing: "Gerund",
    ize: Inf,
    ibe: Inf,
    lar: Adj,
    mum: Adj,
    nes: Pres2,
    nny: Adj,
    ous: Adj,
    que: Adj,
    ger: Noun,
    ber: Noun,
    rol: Sing,
    sis: Sing,
    ogy: Sing,
    oid: Sing,
    ian: Sing,
    zes: Pres2,
    eld: Past,
    ken: Prt,
    ven: Prt,
    ten: Prt,
    ect: Inf,
    ict: Inf,
    ign: Inf,
    oze: Inf,
    ful: Adj,
    bal: Adj,
    ton: Noun,
    pur: Place2
  },
  {
    amed: Past,
    aped: Past,
    ched: Past,
    lked: Past,
    rked: Past,
    reed: Past,
    nded: Past,
    mned: Adj,
    cted: Past,
    dged: Past,
    ield: Sing,
    akis: Last,
    cede: Inf,
    chuk: Last,
    czyk: Last,
    ects: Pres2,
    iend: Sing,
    ends: Vb,
    enko: Last,
    ette: Sing,
    iary: Sing,
    wner: Sing,
    fies: Pres2,
    fore: Avb,
    gate: Inf,
    gone: Adj,
    ices: Plrl,
    ints: Plrl,
    ruct: Inf,
    ines: Plrl,
    ions: Plrl,
    ners: Plrl,
    pers: Plrl,
    lers: Plrl,
    less: Adj,
    llen: Adj,
    made: Adj,
    nsen: Last,
    oses: Pres2,
    ould: Modal,
    some: Adj,
    sson: Last,
    ians: Plrl,
    tion: Sing,
    tage: Noun,
    ique: Sing,
    tive: Adj,
    tors: Noun,
    vice: Sing,
    lier: Sing,
    fier: Sing,
    wned: Past,
    gent: Sing,
    tist: Actor2,
    pist: Actor2,
    rist: Actor2,
    mist: Actor2,
    yist: Actor2,
    vist: Actor2,
    ists: Actor2,
    lite: Sing,
    site: Sing,
    rite: Sing,
    mite: Sing,
    bite: Sing,
    mate: Sing,
    date: Sing,
    ndal: Sing,
    vent: Sing,
    uist: Actor2,
    gist: Actor2,
    note: Sing,
    cide: Sing,
    ence: Sing,
    wide: Adj,
    vide: Inf,
    ract: Inf,
    duce: Inf,
    pose: Inf,
    eive: Inf,
    lyze: Inf,
    lyse: Inf,
    iant: Adj,
    nary: Adj,
    ghty: Adj,
    uent: Adj,
    erer: Actor2,
    bury: Place2,
    dorf: Noun,
    esty: Noun,
    wych: Place2,
    dale: Place2,
    folk: Place2,
    vale: Place2,
    abad: Place2,
    sham: Place2,
    wick: Place2,
    view: Place2
  },
  {
    elist: Actor2,
    holic: Sing,
    phite: Sing,
    tized: Past,
    urned: Past,
    eased: Past,
    ances: Plrl,
    bound: Adj,
    ettes: Plrl,
    fully: Avb,
    ishes: Pres2,
    ities: Plrl,
    marek: Last,
    nssen: Last,
    ology: Noun,
    osome: Sing,
    tment: Sing,
    ports: Plrl,
    rough: Adj,
    tches: Pres2,
    tieth: "Ordinal",
    tures: Plrl,
    wards: Avb,
    where: Avb,
    archy: Noun,
    pathy: Noun,
    opoly: Noun,
    embly: Noun,
    phate: Noun,
    ndent: Sing,
    scent: Sing,
    onist: Actor2,
    anist: Actor2,
    alist: Actor2,
    olist: Actor2,
    icist: Actor2,
    ounce: Inf,
    iable: Adj,
    borne: Adj,
    gnant: Adj,
    inant: Adj,
    igent: Adj,
    atory: Adj,
    rient: Sing,
    dient: Sing,
    maker: Actor2,
    burgh: Place2,
    mouth: Place2,
    ceter: Place2,
    ville: Place2,
    hurst: Place2,
    stead: Place2,
    endon: Place2,
    brook: Place2,
    shire: Place2,
    worth: Noun,
    field: Prop,
    ridge: Place2
  },
  {
    auskas: Last,
    parent: Sing,
    cedent: Sing,
    ionary: Sing,
    cklist: Sing,
    brooke: Place2,
    keeper: Actor2,
    logist: Actor2,
    teenth: "Value",
    worker: Actor2,
    master: Actor2,
    writer: Actor2,
    brough: Place2,
    cester: Place2,
    ington: Place2,
    cliffe: Place2,
    ingham: Place2
  },
  {
    chester: Place2,
    logists: Actor2,
    opoulos: Last,
    borough: Place2,
    sdottir: Last
  }
];

// node_modules/compromise/src/2-two/preTagger/model/patterns/prefixes.js
var Adj2 = "Adjective";
var Noun2 = "Noun";
var Verb = "Verb";
var prefixes_default2 = [
  null,
  null,
  {},
  {
    neo: Noun2,
    bio: Noun2,
    "de-": Verb,
    "re-": Verb,
    "un-": Verb,
    "ex-": Noun2
  },
  {
    anti: Noun2,
    auto: Noun2,
    faux: Adj2,
    hexa: Noun2,
    kilo: Noun2,
    mono: Noun2,
    nano: Noun2,
    octa: Noun2,
    poly: Noun2,
    semi: Adj2,
    tele: Noun2,
    "pro-": Adj2,
    "mis-": Verb,
    "dis-": Verb,
    "pre-": Adj2
  },
  {
    anglo: Noun2,
    centi: Noun2,
    ethno: Noun2,
    ferro: Noun2,
    grand: Noun2,
    hepta: Noun2,
    hydro: Noun2,
    intro: Noun2,
    macro: Noun2,
    micro: Noun2,
    milli: Noun2,
    nitro: Noun2,
    penta: Noun2,
    quasi: Adj2,
    radio: Noun2,
    tetra: Noun2,
    "omni-": Adj2,
    "post-": Adj2
  },
  {
    pseudo: Adj2,
    "extra-": Adj2,
    "hyper-": Adj2,
    "inter-": Adj2,
    "intra-": Adj2,
    "deca-": Adj2
  },
  {
    electro: Noun2
  }
];

// node_modules/compromise/src/2-two/preTagger/model/patterns/endsWith.js
var Adj3 = "Adjective";
var Inf2 = "Infinitive";
var Pres3 = "PresentTense";
var Sing2 = "Singular";
var Past2 = "PastTense";
var Adverb = "Adverb";
var Exp = "Expression";
var Actor3 = "Actor";
var Verb2 = "Verb";
var Noun3 = "Noun";
var Last2 = "LastName";
var endsWith_default = {
  a: [
    [/.[aeiou]na$/, Noun3, "tuna"],
    [/.[oau][wvl]ska$/, Last2],
    [/.[^aeiou]ica$/, Sing2, "harmonica"],
    [/^([hyj]a+)+$/, Exp, "haha"]
  ],
  c: [[/.[^aeiou]ic$/, Adj3]],
  d: [
    [/[aeiou](pp|ll|ss|ff|gg|tt|rr|bb|nn|mm)ed$/, Past2, "popped"],
    [/.[aeo]{2}[bdgmnprvz]ed$/, Past2, "rammed"],
    [/.[aeiou][sg]hed$/, Past2, "gushed"],
    [/.[aeiou]red$/, Past2, "hired"],
    [/.[aeiou]r?ried$/, Past2, "hurried"],
    [/[^aeiou]ard$/, Sing2, "steward"],
    [/[aeiou][^aeiou]id$/, Adj3, ""],
    [/.[vrl]id$/, Adj3, "livid"],
    [/..led$/, Past2, "hurled"],
    [/.[iao]sed$/, Past2, ""],
    [/[aeiou]n?[cs]ed$/, Past2, ""],
    [/[aeiou][rl]?[mnf]ed$/, Past2, ""],
    [/[aeiou][ns]?c?ked$/, Past2, "bunked"],
    [/[aeiou]gned$/, Past2],
    [/[aeiou][nl]?ged$/, Past2],
    [/.[tdbwxyz]ed$/, Past2],
    [/[^aeiou][aeiou][tvx]ed$/, Past2],
    [/.[cdflmnprstv]ied$/, Past2, "emptied"]
  ],
  e: [
    [/.[lnr]ize$/, Inf2, "antagonize"],
    [/.[^aeiou]ise$/, Inf2, "antagonise"],
    [/.[aeiou]te$/, Inf2, "bite"],
    [/.[^aeiou][ai]ble$/, Adj3, "fixable"],
    [/.[^aeiou]eable$/, Adj3, "maleable"],
    [/.[ts]ive$/, Adj3, "festive"],
    [/[a-z]-like$/, Adj3, "woman-like"]
  ],
  h: [
    [/.[^aeiouf]ish$/, Adj3, "cornish"],
    [/.v[iy]ch$/, Last2, "..ovich"],
    [/^ug?h+$/, Exp, "ughh"],
    [/^uh[ -]?oh$/, Exp, "uhoh"],
    [/[a-z]-ish$/, Adj3, "cartoon-ish"]
  ],
  i: [[/.[oau][wvl]ski$/, Last2, "polish-male"]],
  k: [
    [/^(k){2}$/, Exp, "kkkk"]
  ],
  l: [
    [/.[gl]ial$/, Adj3, "familial"],
    [/.[^aeiou]ful$/, Adj3, "fitful"],
    [/.[nrtumcd]al$/, Adj3, "natal"],
    [/.[^aeiou][ei]al$/, Adj3, "familial"]
  ],
  m: [
    [/.[^aeiou]ium$/, Sing2, "magnesium"],
    [/[^aeiou]ism$/, Sing2, "schism"],
    [/^[hu]m+$/, Exp, "hmm"],
    [/^\d+ ?[ap]m$/, "Date", "3am"]
  ],
  n: [
    [/.[lsrnpb]ian$/, Adj3, "republican"],
    [/[^aeiou]ician$/, Actor3, "musician"],
    [/[aeiou][ktrp]in'$/, "Gerund", "cookin'"]
  ],
  o: [
    [/^no+$/, Exp, "noooo"],
    [/^(yo)+$/, Exp, "yoo"],
    [/^wo{2,}[pt]?$/, Exp, "woop"]
  ],
  r: [
    [/.[bdfklmst]ler$/, "Noun"],
    [/[aeiou][pns]er$/, Sing2],
    [/[^i]fer$/, Inf2],
    [/.[^aeiou][ao]pher$/, Actor3],
    [/.[lk]er$/, "Noun"],
    [/.ier$/, "Comparative"]
  ],
  t: [
    [/.[di]est$/, "Superlative"],
    [/.[icldtgrv]ent$/, Adj3],
    [/[aeiou][^aeiou\r\n\u2028\u2029]*ist$/, Adj3],
    [/^[a-z]et$/, Verb2]
  ],
  s: [
    [/.[^aeiou]ises$/, Pres3],
    [/.[rln]ates$/, Pres3],
    [/.[^z]ens$/, Verb2],
    [/.[lstrn]us$/, Sing2],
    [/.[aeiou]sks$/, Pres3],
    [/.[aeiou]kes$/, Pres3],
    [/[aeiou][^aeiou]is$/, Sing2],
    [/[a-z]'s$/, Noun3],
    [/^yes+$/, Exp]
  ],
  v: [
    [/.[^aeiou][ai][kln]ov$/, Last2]
  ],
  y: [
    [/.[cts]hy$/, Adj3],
    [/.[st]ty$/, Adj3],
    [/.[tnl]ary$/, Adj3],
    [/.[oe]ry$/, Sing2],
    [/[rdntkbhs]ly$/, Adverb],
    [/.(gg|bb|zz)ly$/, Adj3],
    [/...lly$/, Adverb],
    [/.[gk]y$/, Adj3],
    [/[bszmp]{2}y$/, Adj3],
    [/.[ai]my$/, Adj3],
    [/[ea]{2}zy$/, Adj3],
    [/.[^aeiou]ity$/, Sing2]
  ]
};

// node_modules/compromise/src/2-two/preTagger/model/patterns/neighbours.js
var vb2 = "Verb";
var nn2 = "Noun";
var neighbours_default = {
  leftTags: [
    ["Adjective", nn2],
    ["Possessive", nn2],
    ["Determiner", nn2],
    ["Adverb", vb2],
    ["Pronoun", vb2],
    ["Value", nn2],
    ["Ordinal", nn2],
    ["Modal", vb2],
    ["Superlative", nn2],
    ["Demonym", nn2],
    ["Honorific", "Person"]
  ],
  leftWords: [
    ["i", vb2],
    ["first", nn2],
    ["it", vb2],
    ["there", vb2],
    ["not", vb2],
    ["because", nn2],
    ["if", nn2],
    ["but", nn2],
    ["who", vb2],
    ["this", nn2],
    ["his", nn2],
    ["when", nn2],
    ["you", vb2],
    ["very", "Adjective"],
    ["old", nn2],
    ["never", vb2],
    ["before", nn2],
    ["a", nn2],
    ["the", nn2],
    ["been", vb2]
  ],
  rightTags: [
    ["Copula", nn2],
    ["PastTense", nn2],
    ["Conjunction", nn2],
    ["Modal", nn2]
  ],
  rightWords: [
    ["there", vb2],
    ["me", vb2],
    ["man", "Adjective"],
    ["him", vb2],
    ["it", vb2],
    ["were", nn2],
    ["took", nn2],
    ["himself", vb2],
    ["went", nn2],
    ["who", nn2],
    ["jr", "Person"]
  ]
};

// node_modules/compromise/src/2-two/preTagger/model/models/_data.js
var _data_default2 = {
  Comparative: "0er:shy,ray,oad,ead|0r:e|0:er~0er:,eat,ver|1ier:y|0der:ad|0ger:ig|2urther:far|0ter:at,wet,ot|4better:good|0mer:im|0ner:hin|0ber:ib|3worse:bad~1:er{eri,wid,rud,g,fak,u,uch,v,t{u,a,o,i},saf,som,am,ip,in,r,s,l{b,pa,ta,t,p},c,e}|0:emier,esser|2:er{ng,ain,ear,air,oor,ss}~",
  Gerund: "3:ing{s{ocu,ucu,ia,s},k{ea,oa,ya,oo},nap,sip,lot,icit,iven,iphon,ing,ong,og,isc,l{l{,e{s,t,w,f,m,y},fa,ca,sta},ia,ai,ei,oi,e,o,au,ou,r,w},au,gram,zz,tz}|4:ing{kk,pp,tt,nn,nsell}|3e:ing{t{a,crea,nea,le,ompe,cre,as{t,w,p},o,u,erou,i{wr,v,ped,c,n}},r{rfe,rseve,dhe,o{st,pl,c,gn,sh,d}},th{rea,nba,wa,i,e}}|4ie:rlying~3:ing{,elop,oop,eap,d{r,ea,oa,ee,l,n,oi,ai,w,oo,ou,au},t{lle,ou,ea,mba,oa,oo,ivo},in{a,rg,o,e,u},al{e,n,u,v},aim,eam,oam,r{e,o,ou,eu,ea,oa,ga,ai},mb,rb}|3e:ing{d,s,ak,ik,ok,v,r,g{,in{fr,p,h}},c,n{i,u,ve,o{l,p,b,h,z},la,wa},u,m{co,u,a,i},z,l,b,p{a,o,y,i}}|5is:being|4:ing{gass,dd,ll{a,e,isti,ci,ntro,atro,xto},mm,rr,gg,bb,ick{m,f},izz}~1ing:te,we,he|0ing:inge,ssip,dnap,dd,t{e{e,arg,dg,k,pr,m,c,i,mp},imi,nefi,ofi,ilo},an{e,h,g,o},l{dia,e{nrav,d,e,rc,l,k}},m{r,ee,l,o},fer{f,m},ng,alog,gg|2ying:ie|0king:rek|0ping:p{o,te,i,a}|0ting:t{e,i{ys,m,qu,f,h,l,n,p},u,a,o}|0ning:in,an,un|0ring:fer,deter~3e:ing{ow,bor,bit,ach}|3:ing{add,hang,egg,spell,cue,program}|4:ing{itt{s,b},donn,penn}|4ie:ying{d,t,l,v}",
  Participle: "0:|3e:den|2:ne|1:d~1:n,mt|3ose:osen|4ake:woken|2:en{be,t,l},ned|3e:tten|4eave:woven|4eeze:ozen|3ine:hone|5et:otten|2in:un|0:run|4eak:oken|3ink:unk|5eek:ought|1d:t|3:bidden|3ing:ung|2im:um|1l:pilt|4eal:olen|2y:in|3y:flown|3ear:orn~0:me|0d:dive|1den:de|0ne:o~",
  PastTense: "0:,eat|1e:lost|2it:at|1d:nt,lt|1:ant,alt,apt,d{e{n{o{b,l,h,p,t,z},i,u,ve,ca,wa},t{a{,cre,ne,me},as{b,t,w},u,ompe,le,cre,o},ath,d{a,e,i,lu,ru,o},g,v,b,s,nti,m{co,i,u,a,ram,y},r{,dhe,eve,rfe,o{sh,b,pl,c,st,gn,p}},c,e,dy,z,l{,a{b,p,h,c}},u,k{a,i,o,u},p{o,a,i,y}},r}|4tch:ught|2et:ot|2ave:ft|1ve:had|2:ed{iven,t{cot,ici,ebu,lo},wing,ocus,ss,ias,ki,tz,zz,l{l,strol,a,ai,oi,ei,o,r,e,ou,au,w},eak,oak,ook}|3:ed{nn,tt,dd,all,pp}|0e:id|2y:aid|3old:eld|3and:ood|2ose:se|3eat:ate|3eak:oke,uck|3ear:ore|4are:were|3ive:ove,ave|2ke:de|3id:bade|3ide:ode|3ine:one|3eal:ole|2in:an,un,on|2ow:ew|2ay:slew|2ee:aw|3ing:ang|2ig:ug|3ink:ank,unk|3ake:ook|2im:am|2ie:ay~2:ed{,t{lle,ou,oo,io,ea,oa},d{ea,oa,ai,oi,ee,oo},in{a,o,e,u},rb,mb,aim,eam,oam,r{e,ai,o,ea,oa,eu,ou,mu},ll{a{c,r,st,w},e{w,qu,h,sm,y}},bang,ong,sg,p{ea,velo,oo,si}}|1et:met|1ot:hot|5ight:fought|1ad:sled|0:bid|4ind:ound|1ed:bred|2un:ran|3ite:ote|0e:bit|1:ited{c,ped,n,v,p}|3eave:wove|3ise:rose|3eeze:oze|3ome:ame|3ake:woke|3ike:ruck|5each:taught|3:ed{bb,gass,mm,rr,ll{nu,lfi,e,tro,xto},gg,ick{m,n,f}}|3is:was|3y:ied|2y:flew|5uy:ought|2aw:drew|3all:ell|3ell:old|2el:elt|3ick:tuck|5ink:hought|5eek:sought|3ang:hung|3ing:ung|5ing:rought|2ep:pt|2o:did|4go:went~0:t{se,be,le,s{ca,hru,co,r},u,hi,li,hur,bea},read,hed|2ot:get|0ed:t{arge,pre,debu,imi,ilo},d{rea{b,h},min,cin},ean,oan,oy,ay,ey,m{o,r,ee,l},ffer,rr,rrow,l{pel,e{an,pe,re,ab,ev,l}},gg,seep|0ted:t{re,ne,bu,i{qu,m,ref,n},o,a}|2at:ysit,pit|0ded:d{a,i,e,o}|2ade:orbid|1t:bend,send,ild|3ood:tand|2d:eed{l,f,p}|3eld:hold|0ned:in,an,un|2an:gin|2un:spin|0t:mean,deal,leap|0d:e{,prid,ris{p,o},ueez,lcom}|1:ide{sl,h}|3ode:ride|3ove:ive{dr,tr,d}|3ave:give|3ft:eave|3se:oose|1d:lee|2aw:see|3one:shine|3ook:ake{s,t,h}|2de:make|2ay:rlie|3ught:catch|1id:pay|2am:wim|0red:deter,fer|3ore:ear{b,w,t}|2ew:ow{bl,r,n}|3ole:teal|0led:al{iti,h,v}|3ank:ink{r,s}|3unk:tink|3oke:eak{br,sp}|3uck:neak|3ang:ing{pr,s}|3ung:wring|2ug:dig|0ped:p{a,o,te,i}~1:d{e{ach,i{d,l,p,t,v},ey,ow,rout,stak,wak},hear},pent|2:ed{add,egg,wing,err,sever,model,spell}|3eat:ate|1ed:ed{bl,f,sp}|3:ed{donn,pitt,vett,upp}|0:fit,quit,shed|1e:fled,lost|1ve:had|2y:aid{l,s}|1ad:led|1d:ent{l,r,sp}|1ght:lit|3ing:rang|2it:sat|4are:were|2in:won",
  PresentTense: "1ve:as|1:es{beli,rli,th}|2:hes~1:s|3is:are|2:es{ocus,ss,ias,o,x,zz}|3:gasses|3y:ies~0s:io,oo,y{a,o,u,e}|0es:sh,ch~1ve:has|1:ies{l,d,t,v}",
  Superlative: "4best:good|0:est|0st:e|1t:orse|0est:shy,gay,ey|2iest:cey~0est:,reat|0gest:ig|2urthest:far|0test:t{o,we,i,a}|1iest:y|0lest:ful|0nest:hin|0:east|3worst:bad|0most:ner,uter~2:est{g,ang,t{a,u,o,i},r{ra,ua,so,di,u,seve,ce},eri,wid,rud,s,l{p,b,t,pa},fin,fak,ip,af,som,am,c,u,v}|3:est{ng,ss}|0:hwest|4ey:riciest~4best:good|0est:full",
  AdjToNoun: "0ness:,ant{s,p},ied,red,e{tiv{rac,ta,isi},nabl},adic,msical,oy,ay|0ion:ect|1ce:nt|1cy:nt{a{vagr,br,li,n,h},icie,ete}|2tion:vant,reet|5tiquity:cient|3or:ent{rd,v}|0y:est|1s:ost|1m:fist|2eat:ot|0itude:pt|2n:ious{bit,ut,ic}|3ty:acious{d,n,v}|2sity:ous{curi,ner,umin}|4y:rious{fu,xu,te,t},etic,tiful|4ur:lamorous|3:ous{umor,gor,e,al,d,y},nate,ortive,ing{st,w,k},atic,ful{orce,ace,se,wer,ight,ct,oy,l,s}|4:ltuous,able{rt,ect,e}|3sy:teous|3ity:ous{ne,ol,il,m}|3inousness:umous|1ment:ed|2ment:hed|2ion:ted{a,o}|2:nted,cused,ical{g,us},tty|2ation:ized,mined|1:ed{is,lin,c}|0ity:id,tund,tic,al,ar|0edness:and|2cy:ate|1ion:erate,lute|2nce:mperate|3e:unate,pensive,ing{ar,ov}|2on:ive{t{c,a,i,rcep},gress,sess,as}|1ity:e{tiv{ac,ea,si},il,r,n,im}|4ce:fensive|0ty:aive,yal,ain|0ry:ave|2ility:ble|3lity:pitable|3tion:irable|4e:uable|3ility:mble|1icity:imple|0ties:btle|1dom:wise|0dom:ee|6fulness:begone|3ement:ing{s,g,t}|3edom:ring|3ance:uring|3ation:iring|4sion:nding|0:anding|3eness:ving|1ess:ning|3ength:ong|2th:ung|2y:ic,estic|3m:stic|5:tistic|3y:tastic|2ry:antic|3ce:mantic|1on:omatic|1sm:ic{gmat,m,o}|0ism:otic,conic,ional|2ism:stical|1iness:y|0th:rm|0liness:an|2pth:ep|3arity:ear|2verty:or~~~"
};
// node_modules/suffix-thumb/src/convert/index.js
var convert = function(str = "", model4 = {}) {
  const { ex = {}, fwd = {}, both = {} } = model4;
  if (Object.hasOwn(ex, str)) {
    return ex[str];
  }
  for (let len = str.length;len >= 0; len -= 1) {
    const suff = str.slice(str.length - len);
    const stem = str.slice(0, str.length - len);
    if (Object.hasOwn(fwd, suff)) {
      return stem + fwd[suff];
    }
    if (Object.hasOwn(both, suff)) {
      return stem + both[suff];
    }
  }
  return str;
};
var convert_default = convert;

// node_modules/suffix-thumb/src/reverse/index.js
var flipObj = function(obj = {}) {
  return Object.fromEntries(Object.entries(obj).map(([key, val]) => [val, key]));
};
var reverse2 = function(model4 = {}) {
  return {
    reversed: true,
    both: flipObj(model4.both),
    ex: flipObj(model4.ex),
    fwd: model4.rev || {},
    rev: model4.fwd || {}
  };
};
var reverse_default = reverse2;
// node_modules/suffix-thumb/src/compress/_lib.js
var sections = ["fwd", "both", "rev", "ex"];
var reserved = /[~|:,{}0-9]/;
var decodeVal = function(key, str) {
  const m2 = str.match(/^[0-9]+/);
  const n3 = m2 ? Number(m2[0]) : 0;
  const tail = m2 ? str.slice(m2[0].length) : str;
  return key.slice(0, key.length - n3) + tail;
};

// node_modules/suffix-thumb/src/compress/unpack.js
var invalid = function() {
  throw new Error("suffix-thumb: invalid packed model");
};
var unpackKeys = function(str, suff = "", out2 = []) {
  let i3 = 0;
  do {
    let chain = "";
    while (i3 < str.length && str[i3] !== "," && str[i3] !== "{") {
      chain += str[i3];
      i3 += 1;
    }
    if (reserved.test(chain)) {
      invalid();
    }
    if (str[i3] === "{") {
      let depth = 1;
      let j2 = i3 + 1;
      while (depth > 0 && j2 < str.length) {
        if (str[j2] === "{") {
          depth += 1;
        } else if (str[j2] === "}") {
          depth -= 1;
        }
        j2 += 1;
      }
      if (depth !== 0 || j2 < str.length && str[j2] !== ",") {
        invalid();
      }
      unpackKeys(str.slice(i3 + 1, j2 - 1), chain + suff, out2);
      i3 = j2;
    } else {
      out2.push(chain + suff);
    }
    i3 += 1;
  } while (i3 <= str.length);
  return out2;
};
var unpackSection = function(str = "") {
  const obj = Object.create(null);
  if (!str) {
    return { ...obj };
  }
  str.split("|").forEach((group) => {
    const i3 = group.indexOf(":");
    const val = group.slice(0, i3);
    const count = val.match(/^[0-9]+/);
    if (i3 < 0 || !count || reserved.test(val.slice(count[0].length))) {
      invalid();
    }
    unpackKeys(group.slice(i3 + 1)).forEach((k2) => {
      if (Number(count[0]) > k2.length) {
        invalid();
      }
      obj[k2] = decodeVal(k2, val);
    });
  });
  return { ...obj };
};
var uncompress = function(str = "") {
  if (typeof str !== "string" || str[0] === "{") {
    throw new Error("suffix-thumb: uncompress expects a packed string. Models made before v6 must be learned again.");
  }
  const parts = str.split("~");
  if (str !== "" && parts.length !== sections.length) {
    invalid();
  }
  const model4 = {};
  sections.forEach((s2, i3) => {
    model4[s2] = unpackSection(parts[i3]);
  });
  return model4;
};
var unpack_default2 = uncompress;
// node_modules/compromise/src/2-two/preTagger/model/models/index.js
var fromPast = unpack_default2(_data_default2.PastTense);
var fromPresent = unpack_default2(_data_default2.PresentTense);
var fromGerund = unpack_default2(_data_default2.Gerund);
var fromParticiple = unpack_default2(_data_default2.Participle);
var toPast = reverse_default(fromPast);
var toPresent = reverse_default(fromPresent);
var toGerund = reverse_default(fromGerund);
var toParticiple = reverse_default(fromParticiple);
var toComparative = unpack_default2(_data_default2.Comparative);
var toSuperlative = unpack_default2(_data_default2.Superlative);
var fromComparative = reverse_default(toComparative);
var fromSuperlative = reverse_default(toSuperlative);
var adjToNoun = unpack_default2(_data_default2.AdjToNoun);
var models_default = {
  fromPast,
  fromPresent,
  fromGerund,
  fromParticiple,
  toPast,
  toPresent,
  toGerund,
  toParticiple,
  toComparative,
  toSuperlative,
  fromComparative,
  fromSuperlative,
  adjToNoun
};

// node_modules/compromise/src/2-two/preTagger/model/regex/regex-normal.js
var regex_normal_default = [
  [email, "Email"],
  [explicitUrl, "Url", "http.."],
  [bareUrl, "Url", ".com"],
  [/^[PMCE]ST$/i, "Timezone", "EST"],
  [/^ma?c'[a-z]{3}/, "LastName", "mc'neil"],
  [/^o'[a-z]{3}/, "LastName", "o'connor"],
  [/^ma?cd[aeiou][a-z]{3}/, "LastName", "mcdonald"],
  [/^(lol)+[sz]$/, "Expression", "lol"],
  [/^wo{2,}a*h?$/, "Expression", "wooah"],
  [/^(hee?){2,}h?$/, "Expression", "hehe"],
  [/^(un|de|re)-[a-z\u00C0-\u00FF]{2}/, "Verb", "un-vite"],
  [/^(m|k|cm|km)\/(s|h|hr)$/, "Unit", "5 k/m"],
  [/^(ug|ng|mg)\/(l|m3|ft3)$/, "Unit", "ug/L"],
  [/[^:/]\/\p{Letter}/u, "SlashedTerm", "love/hate"]
];

// node_modules/compromise/src/2-two/preTagger/model/regex/regex-text.js
var regex_text_default = [
  [/^#[\p{Number}_]*\p{Letter}/u, "HashTag"],
  [/^@\w{2,}$/, "AtMention"],
  [/^([A-Z]\.){2}[A-Z]?/i, ["Acronym", "Noun"], "F.B.I"],
  [/.{3}[lkmnp]in['‘’‛‵′`´]$/, "Gerund", "chillin'"],
  [/.{4}s['‘’‛‵′`´]$/, "Possessive", "flanders'"],
  [/^[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u, "Emoji", "emoji-class"]
];

// node_modules/compromise/src/2-two/preTagger/model/regex/regex-numbers.js
var regex_numbers_default = [
  [/^@1?[0-9](am|pm)$/i, "Time", "3pm"],
  [/^@1?[0-9]:[0-9]{2}(am|pm)?$/i, "Time", "3:30pm"],
  [/^'[0-9]{2}$/, "Year"],
  [/^[012]?[0-9](:[0-5][0-9])(:[0-5][0-9])$/, "Time", "3:12:31"],
  [/^[012]?[0-9](:[0-5][0-9])?(:[0-5][0-9])? ?(am|pm)$/i, "Time", "1:12pm"],
  [/^[012]?[0-9](:[0-5][0-9])(:[0-5][0-9])? ?(am|pm)?$/i, "Time", "1:12:31pm"],
  [/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}/i, "Date", "iso-date"],
  [/^[0-9]{1,4}-[0-9]{1,2}-[0-9]{1,4}$/, "Date", "iso-dash"],
  [/^[0-9]{1,4}\/[0-9]{1,2}\/([0-9]{4}|[0-9]{2})$/, "Date", "iso-slash"],
  [/^[0-9]{1,4}\.[0-9]{1,2}\.[0-9]{1,4}$/, "Date", "iso-dot"],
  [/^[0-9]{1,4}-[a-z]{2,9}-[0-9]{1,4}$/i, "Date", "12-dec-2019"],
  [/^utc ?[+-]?[0-9]+$/, "Timezone", "utc-9"],
  [/^(gmt|utc)[+-][0-9]{1,2}$/i, "Timezone", "gmt-3"],
  [/^[0-9]{3}-[0-9]{4}$/, "PhoneNumber", "421-0029"],
  [/^(\+?[0-9][ -])?[0-9]{3}[ -]?[0-9]{3}-[0-9]{4}$/, "PhoneNumber", "1-800-"],
  [/^[-+]?\p{Currency_Symbol}[-+]?[0-9]+(,[0-9]{3})*(\.[0-9]+)?([kmb]|bn)?\+?$/u, ["Money", "Value"], "$5.30"],
  [/^[-+]?[0-9]+(,[0-9]{3})*(\.[0-9]+)?\p{Currency_Symbol}\+?$/u, ["Money", "Value"], "5.30£"],
  [/^[-+]?[$£]?[0-9]([0-9,.])+(usd|eur|jpy|gbp|cad|aud|chf|cny|hkd|nzd|kr|rub)$/i, ["Money", "Value"], "$400usd"],
  [/^[-+]?[0-9]+(,[0-9]{3})*(\.[0-9]+)?\+?$/, ["Cardinal", "NumericValue"], "5,999"],
  [/^[-+]?[0-9]+(,[0-9]{3})*(\.[0-9]+)?(st|nd|rd|r?th)$/, ["Ordinal", "NumericValue"], "53rd"],
  [/^\.[0-9]+\+?$/, ["Cardinal", "NumericValue"], ".73th"],
  [/^[-+]?[0-9]+(,[0-9]{3})*(\.[0-9]+)?%\+?$/, ["Percent", "Cardinal", "NumericValue"], "-4%"],
  [/^\.[0-9]+%$/, ["Percent", "Cardinal", "NumericValue"], ".3%"],
  [/^[0-9]{1,4}\/[0-9]{1,4}(st|nd|rd|th)?s?$/, ["Fraction", "NumericValue"], "2/3rds"],
  [/^[0-9.]{1,3}[a-z]{0,2}[-–—][0-9]{1,3}[a-z]{0,2}$/, ["Value", "NumberRange"], "3-4"],
  [/^[0-9]{1,2}(:[0-9][0-9])?(am|pm)? ?[-–—] ?[0-9]{1,2}(:[0-9][0-9])?(am|pm)$/, ["Time", "NumberRange"], "3-4pm"],
  [/^[0-9.]+([a-z°]{1,4})$/, "NumericValue", "9km"]
];

// node_modules/compromise/src/2-two/preTagger/model/orgWords.js
var orgWords_default = [
  "academy",
  "administration",
  "agence",
  "agences",
  "agencies",
  "agency",
  "airlines",
  "airways",
  "army",
  "assoc",
  "associates",
  "association",
  "assurance",
  "authority",
  "autorite",
  "aviation",
  "bank",
  "banque",
  "board",
  "boys",
  "brands",
  "brewery",
  "brotherhood",
  "brothers",
  "bureau",
  "cafe",
  "co",
  "caisse",
  "capital",
  "care",
  "cathedral",
  "center",
  "centre",
  "chemicals",
  "choir",
  "chronicle",
  "church",
  "circus",
  "clinic",
  "clinique",
  "club",
  "co",
  "coalition",
  "coffee",
  "collective",
  "college",
  "commission",
  "committee",
  "communications",
  "community",
  "company",
  "comprehensive",
  "computers",
  "confederation",
  "conference",
  "conseil",
  "consulting",
  "containers",
  "corporation",
  "corps",
  "corp",
  "council",
  "crew",
  "data",
  "departement",
  "department",
  "departments",
  "design",
  "development",
  "directorate",
  "division",
  "drilling",
  "education",
  "eglise",
  "electric",
  "electricity",
  "energy",
  "ensemble",
  "enterprise",
  "enterprises",
  "entertainment",
  "estate",
  "etat",
  "faculty",
  "faction",
  "federation",
  "financial",
  "fm",
  "foundation",
  "fund",
  "gas",
  "gazette",
  "girls",
  "government",
  "group",
  "guild",
  "herald",
  "holdings",
  "hospital",
  "hotel",
  "hotels",
  "inc",
  "industries",
  "institut",
  "institute",
  "institutes",
  "insurance",
  "international",
  "interstate",
  "investment",
  "investments",
  "investors",
  "journal",
  "laboratory",
  "labs",
  "llc",
  "ltd",
  "limited",
  "machines",
  "magazine",
  "management",
  "marine",
  "marketing",
  "markets",
  "media",
  "memorial",
  "ministere",
  "ministry",
  "military",
  "mobile",
  "motor",
  "motors",
  "musee",
  "museum",
  "news",
  "observatory",
  "office",
  "oil",
  "optical",
  "orchestra",
  "organization",
  "partners",
  "partnership",
  "petrol",
  "petroleum",
  "pharmacare",
  "pharmaceutical",
  "pharmaceuticals",
  "pizza",
  "plc",
  "police",
  "politburo",
  "polytechnic",
  "post",
  "power",
  "press",
  "productions",
  "quartet",
  "radio",
  "reserve",
  "resources",
  "restaurant",
  "restaurants",
  "savings",
  "school",
  "securities",
  "service",
  "services",
  "societe",
  "subsidiary",
  "society",
  "sons",
  "subcommittee",
  "syndicat",
  "systems",
  "telecommunications",
  "telegraph",
  "television",
  "times",
  "tribunal",
  "tv",
  "union",
  "university",
  "utilities",
  "workers"
].reduce((h2, str) => {
  h2[str] = true;
  return h2;
}, {});

// node_modules/compromise/src/2-two/preTagger/model/placeWords.js
var placeWords_default = [
  "atoll",
  "basin",
  "bay",
  "beach",
  "bluff",
  "bog",
  "camp",
  "canyon",
  "canyons",
  "cape",
  "cave",
  "caves",
  "cliffs",
  "coast",
  "cove",
  "coves",
  "crater",
  "crossing",
  "creek",
  "desert",
  "dune",
  "dunes",
  "downs",
  "estates",
  "escarpment",
  "estuary",
  "falls",
  "fjord",
  "fjords",
  "forest",
  "forests",
  "glacier",
  "gorge",
  "gorges",
  "grove",
  "gulf",
  "gully",
  "highland",
  "heights",
  "hollow",
  "hill",
  "hills",
  "inlet",
  "island",
  "islands",
  "isthmus",
  "junction",
  "knoll",
  "lagoon",
  "lake",
  "lakeshore",
  "marsh",
  "marshes",
  "mount",
  "mountain",
  "mountains",
  "narrows",
  "peninsula",
  "plains",
  "plateau",
  "pond",
  "rapids",
  "ravine",
  "reef",
  "reefs",
  "ridge",
  "river",
  "rivers",
  "sandhill",
  "shoal",
  "shore",
  "shoreline",
  "shores",
  "strait",
  "straits",
  "springs",
  "stream",
  "swamp",
  "tombolo",
  "trail",
  "trails",
  "trench",
  "valley",
  "vallies",
  "village",
  "volcano",
  "waterfall",
  "watershed",
  "wetland",
  "woods",
  "acres",
  "burough",
  "county",
  "district",
  "municipality",
  "prefecture",
  "province",
  "region",
  "reservation",
  "state",
  "territory",
  "borough",
  "metropolis",
  "downtown",
  "uptown",
  "midtown",
  "city",
  "town",
  "township",
  "hamlet",
  "country",
  "kingdom",
  "enclave",
  "neighbourhood",
  "neighborhood",
  "kingdom",
  "ward",
  "zone",
  "airport",
  "amphitheater",
  "arch",
  "arena",
  "auditorium",
  "bar",
  "barn",
  "basilica",
  "battlefield",
  "bridge",
  "building",
  "castle",
  "centre",
  "coliseum",
  "cineplex",
  "complex",
  "dam",
  "farm",
  "field",
  "fort",
  "garden",
  "gardens",
  "gymnasium",
  "hall",
  "house",
  "levee",
  "library",
  "manor",
  "memorial",
  "monument",
  "museum",
  "gallery",
  "palace",
  "pillar",
  "pits",
  "plantation",
  "playhouse",
  "quarry",
  "sportsfield",
  "sportsplex",
  "stadium",
  "terrace",
  "terraces",
  "theater",
  "tower",
  "park",
  "parks",
  "site",
  "ranch",
  "raceway",
  "sportsplex",
  "ave",
  "st",
  "street",
  "rd",
  "road",
  "lane",
  "landing",
  "crescent",
  "cr",
  "way",
  "tr",
  "terrace",
  "avenue"
].reduce((h2, str) => {
  h2[str] = true;
  return h2;
}, {});

// node_modules/compromise/src/2-two/preTagger/methods/transform/nouns/toSingular/_rules.js
var _rules_default2 = [
  [/([^v])ies$/i, "$1y"],
  [/(ise)s$/i, "$1"],
  [/(kn|[^o]l|w)ives$/i, "$1ife"],
  [/^((?:ca|e|ha|(?:our|them|your)?se|she|wo)l|lea|loa|shea|thie)ves$/i, "$1f"],
  [/^(dwar|handkerchie|hoo|scar|whar)ves$/i, "$1f"],
  [/(antenn|formul|nebul|vertebr|vit)ae$/i, "$1a"],
  [/(octop|vir|radi|nucle|fung|cact|stimul)(i)$/i, "$1us"],
  [/(buffal|tomat|tornad)(oes)$/i, "$1o"],
  [/(ause)s$/i, "$1"],
  [/(ease)s$/i, "$1"],
  [/(ious)es$/i, "$1"],
  [/(ouse)s$/i, "$1"],
  [/(ose)s$/i, "$1"],
  [/(..ase)s$/i, "$1"],
  [/(..[aeiu]s)es$/i, "$1"],
  [/(vert|ind|cort)(ices)$/i, "$1ex"],
  [/(matr|append)(ices)$/i, "$1ix"],
  [/([xo]|ch|ss|sh)es$/i, "$1"],
  [/men$/i, "man"],
  [/(n)ews$/i, "$1ews"],
  [/([ti])a$/i, "$1um"],
  [/([^aeiouy]|qu)ies$/i, "$1y"],
  [/(s)eries$/i, "$1eries"],
  [/(m)ovies$/i, "$1ovie"],
  [/(cris|ax|test)es$/i, "$1is"],
  [/(alias|status)es$/i, "$1"],
  [/(ss)$/i, "$1"],
  [/(ic)s$/i, "$1"],
  [/s$/i, ""]
];

// node_modules/compromise/src/2-two/preTagger/methods/transform/nouns/toSingular/index.js
var invertObj = function(obj) {
  return Object.keys(obj).reduce((h2, k2) => {
    h2[obj[k2]] = k2;
    return h2;
  }, {});
};
var toSingular = function(str, model4) {
  const { irregularPlurals } = model4.two;
  const invert = invertObj(irregularPlurals);
  if (Object.hasOwn(invert, str)) {
    return invert[str];
  }
  for (let i3 = 0;i3 < _rules_default2.length; i3++) {
    if (_rules_default2[i3][0].test(str) === true) {
      str = str.replace(_rules_default2[i3][0], _rules_default2[i3][1]);
      return str;
    }
  }
  return str;
};
var toSingular_default = toSingular;

// node_modules/compromise/src/2-two/preTagger/methods/transform/nouns/index.js
var all = function(str, model4) {
  const arr = [str];
  const p5 = toPlural_default(str, model4);
  if (p5 !== str) {
    arr.push(p5);
  }
  const s2 = toSingular_default(str, model4);
  if (s2 !== str) {
    arr.push(s2);
  }
  return arr;
};
var nouns_default2 = { toPlural: toPlural_default, toSingular: toSingular_default, all };

// node_modules/compromise/src/2-two/preTagger/methods/transform/verbs/getTense/_guess.js
var guessVerb = {
  Gerund: ["ing"],
  Actor: ["erer"],
  Infinitive: [
    "ate",
    "ize",
    "tion",
    "rify",
    "then",
    "ress",
    "ify",
    "age",
    "nce",
    "ect",
    "ise",
    "ine",
    "ish",
    "ace",
    "ash",
    "ure",
    "tch",
    "end",
    "ack",
    "and",
    "ute",
    "ade",
    "ock",
    "ite",
    "ase",
    "ose",
    "use",
    "ive",
    "int",
    "nge",
    "lay",
    "est",
    "ain",
    "ant",
    "ent",
    "eed",
    "er",
    "le",
    "unk",
    "ung",
    "upt",
    "en"
  ],
  PastTense: ["ept", "ed", "lt", "nt", "ew", "ld"],
  PresentTense: [
    "rks",
    "cks",
    "nks",
    "ngs",
    "mps",
    "tes",
    "zes",
    "ers",
    "les",
    "acks",
    "ends",
    "ands",
    "ocks",
    "lays",
    "eads",
    "lls",
    "els",
    "ils",
    "ows",
    "nds",
    "ays",
    "ams",
    "ars",
    "ops",
    "ffs",
    "als",
    "urs",
    "lds",
    "ews",
    "ips",
    "es",
    "ts",
    "ns"
  ],
  Participle: ["ken", "wn"]
};
guessVerb = Object.keys(guessVerb).reduce((h2, k2) => {
  guessVerb[k2].forEach((a2) => h2[a2] = k2);
  return h2;
}, {});
var _guess_default = guessVerb;

// node_modules/compromise/src/2-two/preTagger/methods/transform/verbs/getTense/index.js
var getTense = function(str) {
  const three = str.substring(str.length - 3);
  if (Object.hasOwn(_guess_default, three) === true) {
    return _guess_default[three];
  }
  const two = str.substring(str.length - 2);
  if (Object.hasOwn(_guess_default, two) === true) {
    return _guess_default[two];
  }
  const one = str.substring(str.length - 1);
  if (one === "s") {
    return "PresentTense";
  }
  return null;
};
var getTense_default = getTense;

// node_modules/compromise/src/2-two/preTagger/methods/transform/verbs/toInfinitive/index.js
var toParts = function(str, model4) {
  let prefix3 = "";
  let prefixes = {};
  if (model4.one && model4.one.prefixes) {
    prefixes = model4.one.prefixes;
  }
  let [verb, particle] = str.split(/ /);
  if (particle && prefixes[verb] === true) {
    prefix3 = verb;
    verb = particle;
    particle = "";
  }
  return {
    prefix: prefix3,
    verb,
    particle
  };
};
var copulaMap = {
  are: "be",
  were: "be",
  been: "be",
  is: "be",
  am: "be",
  was: "be",
  be: "be",
  being: "be"
};
var toInfinitive = function(str, model4, tense) {
  const { fromPast: fromPast2, fromPresent: fromPresent2, fromGerund: fromGerund2, fromParticiple: fromParticiple2 } = model4.two.models;
  const { prefix: prefix3, verb, particle } = toParts(str, model4);
  let inf = "";
  if (!tense) {
    tense = getTense_default(str);
  }
  if (Object.hasOwn(copulaMap, str)) {
    inf = copulaMap[str];
  } else if (tense === "Participle") {
    inf = convert_default(verb, fromParticiple2);
  } else if (tense === "PastTense") {
    inf = convert_default(verb, fromPast2);
  } else if (tense === "PresentTense") {
    inf = convert_default(verb, fromPresent2);
  } else if (tense === "Gerund") {
    inf = convert_default(verb, fromGerund2);
  } else {
    return str;
  }
  if (particle) {
    inf += " " + particle;
  }
  if (prefix3) {
    inf = prefix3 + " " + inf;
  }
  return inf;
};
var toInfinitive_default = toInfinitive;

// node_modules/compromise/src/2-two/preTagger/methods/transform/verbs/conjugate/index.js
var parse3 = (inf) => {
  if (/ /.test(inf)) {
    return inf.split(/ /);
  }
  return [inf, ""];
};
var conjugate = function(inf, model4) {
  const { toPast: toPast2, toPresent: toPresent2, toGerund: toGerund2, toParticiple: toParticiple2 } = model4.two.models;
  if (inf === "be") {
    return {
      Infinitive: inf,
      Gerund: "being",
      PastTense: "was",
      Participle: "been",
      PresentTense: "is"
    };
  }
  const [str, particle] = parse3(inf);
  const found = {
    Infinitive: str,
    PastTense: convert_default(str, toPast2),
    PresentTense: convert_default(str, toPresent2),
    Gerund: convert_default(str, toGerund2),
    FutureTense: "will " + str
  };
  let pastPrt = convert_default(str, toParticiple2);
  if (pastPrt !== inf && pastPrt !== found.PastTense) {
    const lex = model4.one.lexicon || {};
    if (lex[pastPrt] === "Participle" || lex[pastPrt] === "Adjective") {
      if (inf === "play") {
        pastPrt = "played";
      }
      found.Participle = pastPrt;
    }
  }
  if (particle) {
    Object.keys(found).forEach((k2) => {
      found[k2] += " " + particle;
    });
  }
  return found;
};
var conjugate_default = conjugate;

// node_modules/compromise/src/2-two/preTagger/methods/transform/verbs/index.js
var all2 = function(str, model4) {
  const res = conjugate_default(str, model4);
  delete res.FutureTense;
  return Object.values(res).filter((s2) => s2);
};
var verbs_default = {
  toInfinitive: toInfinitive_default,
  conjugate: conjugate_default,
  all: all2
};

// node_modules/compromise/src/2-two/preTagger/methods/transform/adjectives/inflect.js
var toSuperlative2 = function(adj, model4) {
  const mod = model4.two.models.toSuperlative;
  return convert_default(adj, mod);
};
var toComparative2 = function(adj, model4) {
  const mod = model4.two.models.toComparative;
  return convert_default(adj, mod);
};
var fromComparative2 = function(adj, model4) {
  const mod = model4.two.models.fromComparative;
  return convert_default(adj, mod);
};
var fromSuperlative2 = function(adj, model4) {
  const mod = model4.two.models.fromSuperlative;
  return convert_default(adj, mod);
};
var toNoun = function(adj, model4) {
  const mod = model4.two.models.adjToNoun;
  return convert_default(adj, mod);
};

// node_modules/compromise/src/2-two/preTagger/methods/transform/adjectives/conjugate/lib.js
var suffixLoop = function(str = "", suffixes2 = []) {
  const len = str.length;
  const max2 = len <= 6 ? len - 1 : 6;
  for (let i3 = max2;i3 >= 1; i3 -= 1) {
    const suffix2 = str.substring(len - i3, str.length);
    if (Object.hasOwn(suffixes2[suffix2.length], suffix2) === true) {
      const pre = str.slice(0, len - i3);
      const post = suffixes2[suffix2.length][suffix2];
      return pre + post;
    }
  }
  return null;
};
var lib_default6 = suffixLoop;

// node_modules/compromise/src/2-two/preTagger/methods/transform/adjectives/conjugate/fromAdverb.js
var s2 = "ically";
var ical = new Set([
  "analyt" + s2,
  "chem" + s2,
  "class" + s2,
  "clin" + s2,
  "crit" + s2,
  "ecolog" + s2,
  "electr" + s2,
  "empir" + s2,
  "frant" + s2,
  "grammat" + s2,
  "ident" + s2,
  "ideolog" + s2,
  "log" + s2,
  "mag" + s2,
  "mathemat" + s2,
  "mechan" + s2,
  "med" + s2,
  "method" + s2,
  "method" + s2,
  "mus" + s2,
  "phys" + s2,
  "phys" + s2,
  "polit" + s2,
  "pract" + s2,
  "rad" + s2,
  "satir" + s2,
  "statist" + s2,
  "techn" + s2,
  "technolog" + s2,
  "theoret" + s2,
  "typ" + s2,
  "vert" + s2,
  "whims" + s2
]);
var suffixes2 = [
  null,
  {},
  { ly: "" },
  {
    ily: "y",
    bly: "ble",
    ply: "ple"
  },
  {
    ally: "al",
    rply: "rp"
  },
  {
    ually: "ual",
    ially: "ial",
    cally: "cal",
    eally: "eal",
    rally: "ral",
    nally: "nal",
    mally: "mal",
    eeply: "eep",
    eaply: "eap"
  },
  {
    ically: "ic"
  }
];
var noAdj = new Set([
  "early",
  "only",
  "hourly",
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "mostly",
  "duly",
  "unduly",
  "especially",
  "undoubtedly",
  "conversely",
  "namely",
  "exceedingly",
  "presumably",
  "accordingly",
  "overly",
  "best",
  "latter",
  "little",
  "long",
  "low"
]);
var exceptions = {
  wholly: "whole",
  fully: "full",
  truly: "true",
  gently: "gentle",
  singly: "single",
  customarily: "customary",
  idly: "idle",
  publically: "public",
  quickly: "quick",
  superbly: "superb",
  cynically: "cynical",
  well: "good"
};
var toAdjective = function(str) {
  if (!str.endsWith("ly")) {
    return null;
  }
  if (ical.has(str)) {
    return str.replace(/ically/, "ical");
  }
  if (noAdj.has(str)) {
    return null;
  }
  if (Object.hasOwn(exceptions, str)) {
    return exceptions[str];
  }
  return lib_default6(str, suffixes2) || str;
};
var fromAdverb_default = toAdjective;

// node_modules/compromise/src/2-two/preTagger/methods/transform/adjectives/conjugate/toAdverb.js
var suffixes3 = [
  null,
  {
    y: "ily"
  },
  {
    ly: "ly",
    ic: "ically"
  },
  {
    ial: "ially",
    ual: "ually",
    tle: "tly",
    ble: "bly",
    ple: "ply",
    ary: "arily"
  },
  {},
  {},
  {}
];
var exceptions2 = {
  cool: "cooly",
  whole: "wholly",
  full: "fully",
  good: "well",
  idle: "idly",
  public: "publicly",
  single: "singly",
  special: "especially"
};
var toAdverb = function(str) {
  if (Object.hasOwn(exceptions2, str)) {
    return exceptions2[str];
  }
  let adv = lib_default6(str, suffixes3);
  if (!adv) {
    adv = str + "ly";
  }
  return adv;
};
var toAdverb_default = toAdverb;

// node_modules/compromise/src/2-two/preTagger/methods/transform/adjectives/index.js
var all3 = function(str, model4) {
  let arr = [str];
  arr.push(toSuperlative2(str, model4));
  arr.push(toComparative2(str, model4));
  arr.push(toAdverb_default(str));
  arr = arr.filter((s3) => s3);
  arr = new Set(arr);
  return Array.from(arr);
};
var adjectives_default = {
  toSuperlative: toSuperlative2,
  toComparative: toComparative2,
  toAdverb: toAdverb_default,
  toNoun,
  fromAdverb: fromAdverb_default,
  fromSuperlative: fromSuperlative2,
  fromComparative: fromComparative2,
  all: all3
};

// node_modules/compromise/src/2-two/preTagger/methods/transform/index.js
var transform_default = {
  noun: nouns_default2,
  verb: verbs_default,
  adjective: adjectives_default
};

// node_modules/compromise/src/2-two/preTagger/methods/expand/byTag.js
var byTag_default = {
  Singular: (word, lex, methods17, model4) => {
    const already = model4.one.lexicon;
    const plural = methods17.two.transform.noun.toPlural(word, model4);
    if (!already[plural]) {
      lex[plural] ||= "Plural";
    }
  },
  Actor: (word, lex, methods17, model4) => {
    const already = model4.one.lexicon;
    const plural = methods17.two.transform.noun.toPlural(word, model4);
    if (!already[plural]) {
      lex[plural] ||= ["Plural", "Actor"];
    }
  },
  Comparable: (word, lex, methods17, model4) => {
    const already = model4.one.lexicon;
    const { toSuperlative: toSuperlative3, toComparative: toComparative3 } = methods17.two.transform.adjective;
    const sup = toSuperlative3(word, model4);
    if (!already[sup]) {
      lex[sup] ||= "Superlative";
    }
    const comp = toComparative3(word, model4);
    if (!already[comp]) {
      lex[comp] ||= "Comparative";
    }
    lex[word] = "Adjective";
  },
  Demonym: (word, lex, methods17, model4) => {
    const plural = methods17.two.transform.noun.toPlural(word, model4);
    lex[plural] ||= ["Demonym", "Plural"];
  },
  Infinitive: (word, lex, methods17, model4) => {
    const already = model4.one.lexicon;
    const all4 = methods17.two.transform.verb.conjugate(word, model4);
    Object.entries(all4).forEach((a2) => {
      if (!already[a2[1]] && !lex[a2[1]] && a2[0] !== "FutureTense") {
        lex[a2[1]] = a2[0];
      }
    });
  },
  PhrasalVerb: (word, lex, methods17, model4) => {
    const already = model4.one.lexicon;
    lex[word] = ["PhrasalVerb", "Infinitive"];
    const _multi = model4.one._multiCache;
    const [inf, rest] = word.split(" ");
    if (!already[inf]) {
      lex[inf] ||= "Infinitive";
    }
    const all4 = methods17.two.transform.verb.conjugate(inf, model4);
    delete all4.FutureTense;
    Object.entries(all4).forEach((a2) => {
      if (a2[0] === "Actor" || a2[1] === "") {
        return;
      }
      if (!lex[a2[1]] && !already[a2[1]]) {
        lex[a2[1]] = a2[0];
      }
      _multi[a2[1]] = 2;
      const str = a2[1] + " " + rest;
      lex[str] ||= [a2[0], "PhrasalVerb"];
    });
  },
  Multiple: (word, lex) => {
    lex[word] = ["Multiple", "Cardinal"];
    lex[word + "th"] = ["Multiple", "Ordinal"];
    lex[word + "ths"] = ["Multiple", "Fraction"];
  },
  Cardinal: (word, lex) => {
    lex[word] = ["TextValue", "Cardinal"];
  },
  Ordinal: (word, lex) => {
    lex[word] = ["TextValue", "Ordinal"];
    lex[word + "s"] = ["TextValue", "Fraction"];
  },
  Place: (word, lex) => {
    lex[word] = ["Place", "ProperNoun"];
  },
  Region: (word, lex) => {
    lex[word] = ["Region", "ProperNoun"];
  }
};

// node_modules/compromise/src/2-two/preTagger/methods/expand/index.js
var expand3 = function(words, world2) {
  const { methods: methods17, model: model4 } = world2;
  const lex = {};
  const _multi = {};
  Object.keys(words).forEach((word) => {
    const tag = words[word];
    word = word.toLowerCase().trim();
    word = word.replace(/'s\b/, "");
    const split2 = word.split(/ /);
    if (split2.length > 1) {
      if (_multi[split2[0]] === undefined || split2.length > _multi[split2[0]]) {
        _multi[split2[0]] = split2.length;
      }
    }
    if (Object.hasOwn(byTag_default, tag) === true) {
      byTag_default[tag](word, lex, methods17, model4);
    }
    lex[word] ||= tag;
  });
  delete lex[""];
  delete lex[null];
  delete lex[" "];
  return { lex, _multi };
};
var expand_default2 = expand3;

// node_modules/compromise/src/2-two/preTagger/methods/quickSplit.js
var splitOn = function(terms, i3) {
  const isNum = /^[0-9]+$/;
  const term = terms[i3];
  if (!term) {
    return false;
  }
  const maybeDate = new Set(["may", "april", "august", "jan"]);
  if (term.normal === "like" || maybeDate.has(term.normal)) {
    return false;
  }
  if (term.tags.has("Place") || term.tags.has("Date")) {
    return false;
  }
  if (terms[i3 - 1]) {
    const lastTerm = terms[i3 - 1];
    if (lastTerm.tags.has("Date") || maybeDate.has(lastTerm.normal)) {
      return false;
    }
    if (lastTerm.tags.has("Adjective") || term.tags.has("Adjective")) {
      return false;
    }
  }
  const str = term.normal;
  if (str.length === 1 || str.length === 2 || str.length === 4) {
    if (isNum.test(str)) {
      return false;
    }
  }
  return true;
};
var quickSplit = function(document) {
  const splitHere = /[,:;]/;
  const arr = [];
  document.forEach((terms) => {
    let start2 = 0;
    terms.forEach((term, i3) => {
      if (splitHere.test(term.post) && splitOn(terms, i3 + 1)) {
        arr.push(terms.slice(start2, i3 + 1));
        start2 = i3 + 1;
      }
    });
    if (start2 < terms.length) {
      arr.push(terms.slice(start2, terms.length));
    }
  });
  return arr;
};
var quickSplit_default = quickSplit;

// node_modules/compromise/src/2-two/preTagger/methods/looksPlural.js
var isPlural = {
  e: ["mice", "louse", "antennae", "formulae", "nebulae", "vertebrae", "vitae"],
  i: ["tia", "octopi", "viri", "radii", "nuclei", "fungi", "cacti", "stimuli"],
  n: ["men"],
  t: ["feet"]
};
var exceptions3 = new Set([
  "israelis",
  "menus",
  "logos"
]);
var notPlural = [
  "bus",
  "mas",
  "was",
  "ias",
  "xas",
  "vas",
  "cis",
  "lis",
  "nis",
  "ois",
  "ris",
  "sis",
  "tis",
  "xis",
  "aus",
  "cus",
  "eus",
  "fus",
  "gus",
  "ius",
  "lus",
  "nus",
  "das",
  "ous",
  "pus",
  "rus",
  "sus",
  "tus",
  "xus",
  "aos",
  "igos",
  "ados",
  "ogos",
  "'s",
  "ss"
];
var looksPlural = function(str) {
  if (!str || str.length <= 3) {
    return false;
  }
  if (exceptions3.has(str)) {
    return true;
  }
  const end2 = str[str.length - 1];
  if (Object.hasOwn(isPlural, end2)) {
    return isPlural[end2].find((suff) => str.endsWith(suff));
  }
  if (end2 !== "s") {
    return false;
  }
  if (notPlural.find((suff) => str.endsWith(suff))) {
    return false;
  }
  return true;
};
var looksPlural_default = looksPlural;

// node_modules/compromise/src/2-two/preTagger/methods/index.js
var methods_default9 = {
  two: {
    quickSplit: quickSplit_default,
    expandLexicon: expand_default2,
    transform: transform_default,
    looksPlural: looksPlural_default
  }
};

// node_modules/compromise/src/2-two/preTagger/model/_expand/irregulars.js
var expandIrregulars = function(model4) {
  const { irregularPlurals } = model4.two;
  const { lexicon: lexicon4 } = model4.one;
  Object.entries(irregularPlurals).forEach((a2) => {
    lexicon4[a2[0]] ||= "Singular";
    lexicon4[a2[1]] ||= "Plural";
  });
  return model4;
};
var irregulars_default = expandIrregulars;

// node_modules/compromise/src/2-two/preTagger/model/_expand/index.js
var tmpModel2 = {
  one: { lexicon: {} },
  two: { models: models_default }
};
var switchDefaults = {
  "Actor|Verb": "Actor",
  "Adj|Gerund": "Adjective",
  "Adj|Noun": "Adjective",
  "Adj|Past": "Adjective",
  "Adj|Present": "Adjective",
  "Noun|Verb": "Singular",
  "Noun|Gerund": "Gerund",
  "Person|Noun": "Noun",
  "Person|Date": "Month",
  "Person|Verb": "FirstName",
  "Person|Place": "Person",
  "Person|Adj": "Comparable",
  "Plural|Verb": "Plural",
  "Unit|Noun": "Noun"
};
var expandLexicon = function(words, model4) {
  const world2 = { model: model4, methods: methods_default9 };
  const { lex, _multi } = methods_default9.two.expandLexicon(words, world2);
  Object.assign(model4.one.lexicon, lex);
  Object.assign(model4.one._multiCache, _multi);
  return model4;
};
var addUncountables = function(words, model4) {
  Object.keys(words).forEach((k2) => {
    if (words[k2] === "Uncountable") {
      model4.two.uncountable[k2] = true;
      words[k2] = "Uncountable";
    }
  });
  return model4;
};
var expandVerb = function(str, words, doPresent) {
  const obj = conjugate_default(str, tmpModel2);
  words[obj.PastTense] ||= "PastTense";
  words[obj.Gerund] ||= "Gerund";
  if (doPresent === true) {
    words[obj.PresentTense] ||= "PresentTense";
  }
};
var expandAdjective = function(str, words, model4) {
  const sup = toSuperlative2(str, model4);
  words[sup] ||= "Superlative";
  const comp = toComparative2(str, model4);
  words[comp] ||= "Comparative";
};
var expandNoun = function(str, words, model4) {
  const plur = toPlural_default(str, model4);
  words[plur] ||= "Plural";
};
var expandVariable = function(switchWords, model4) {
  const words = {};
  const lex = model4.one.lexicon;
  Object.keys(switchWords).forEach((w) => {
    const name = switchWords[w];
    words[w] = switchDefaults[name];
    if (name === "Noun|Verb" || name === "Person|Verb" || name === "Actor|Verb") {
      expandVerb(w, lex, false);
    }
    if (name === "Adj|Present") {
      expandVerb(w, lex, true);
      expandAdjective(w, lex, model4);
    }
    if (name === "Person|Adj") {
      expandAdjective(w, lex, model4);
    }
    if (name === "Adj|Gerund" || name === "Noun|Gerund") {
      const inf = toInfinitive_default(w, tmpModel2, "Gerund");
      if (!lex[inf]) {
        words[inf] = "Infinitive";
      }
    }
    if (name === "Noun|Gerund" || name === "Adj|Noun" || name === "Person|Noun") {
      expandNoun(w, lex, model4);
    }
    if (name === "Adj|Past") {
      const inf = toInfinitive_default(w, tmpModel2, "PastTense");
      if (inf !== w && !lex[inf]) {
        words[inf] = "Infinitive";
      }
    }
  });
  model4 = expandLexicon(words, model4);
  return model4;
};
var expand4 = function(model4) {
  model4 = expandLexicon(model4.one.lexicon, model4);
  model4 = addUncountables(model4.one.lexicon, model4);
  model4 = expandVariable(model4.two.switches, model4);
  model4 = irregulars_default(model4);
  return model4;
};
var _expand_default = expand4;

// node_modules/compromise/src/2-two/preTagger/model/index.js
var model4 = {
  one: {
    _multiCache: {},
    lexicon: lexicon3,
    frozenLex: frozenLex_default
  },
  two: {
    irregularPlurals: plurals_default,
    models: models_default,
    suffixPatterns: suffixes_default2,
    prefixPatterns: prefixes_default2,
    endsWith: endsWith_default,
    neighbours: neighbours_default,
    regexNormal: regex_normal_default,
    regexText: regex_text_default,
    regexNumbers: regex_numbers_default,
    switches,
    clues: clues_default,
    uncountable: {},
    orgWords: orgWords_default,
    placeWords: placeWords_default
  }
};
model4 = _expand_default(model4);
var model_default3 = model4;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/1st-pass/01-colons.js
var byPunctuation = function(terms, i3, model5, world2) {
  const setTag2 = world2.methods.one.setTag;
  if (i3 === 0 && terms.length >= 3) {
    const hasColon = /:/;
    const post = terms[0].post;
    if (hasColon.test(post)) {
      const nextTerm = terms[1];
      if (nextTerm.tags.has("Value") || nextTerm.tags.has("Email") || nextTerm.tags.has("PhoneNumber")) {
        return;
      }
      setTag2([terms[0]], "Expression", world2, null, `2-punct-colon''`);
    }
  }
};
var _01_colons_default = byPunctuation;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/1st-pass/02-hyphens.js
var byHyphen = function(terms, i3, model5, world2) {
  const setTag2 = world2.methods.one.setTag;
  if (terms[i3].post === "-" && terms[i3 + 1]) {
    setTag2([terms[i3], terms[i3 + 1]], "Hyphenated", world2, null, `1-punct-hyphen''`);
  }
};
var _02_hyphens_default = byHyphen;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/2nd-pass/00-tagSwitch.js
var prefix3 = /^(under|over|mis|re|un|dis|semi)-?/;
var tagSwitch = function(terms, i3, model5) {
  const switches2 = model5.two.switches;
  const term = terms[i3];
  if (Object.hasOwn(switches2, term.normal)) {
    term.switch = switches2[term.normal];
    return;
  }
  if (prefix3.test(term.normal)) {
    const stem = term.normal.replace(prefix3, "");
    if (stem.length > 3 && Object.hasOwn(switches2, stem)) {
      term.switch = switches2[stem];
    }
  }
};
var _00_tagSwitch_default = tagSwitch;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/_fastTag.js
var log2 = (term, tag, reason = "") => {
  const yellow = (str) => "\x1B[33m\x1B[3m" + str + "\x1B[0m";
  const i3 = (str) => "\x1B[3m" + str + "\x1B[0m";
  const word = term.text || "[" + term.implicit + "]";
  if (typeof tag !== "string" && tag.length > 2) {
    tag = tag.slice(0, 2).join(", #") + " +";
  }
  tag = typeof tag !== "string" ? tag.join(", #") : tag;
  console.log(` ${yellow(word).padEnd(24)} \x1B[32m→\x1B[0m #${tag.padEnd(22)}  ${i3(reason)}`);
};
var fastTag = function(term, tag, reason) {
  if (!tag || tag.length === 0) {
    return;
  }
  if (term.frozen === true) {
    return;
  }
  if (debug_default.tags) {
    log2(term, tag, reason);
  }
  term.tags ||= new Set;
  if (typeof tag === "string") {
    term.tags.add(tag);
  } else {
    tag.forEach((tg) => term.tags.add(tg));
  }
};
var _fastTag_default = fastTag;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/_fillTags.js
var uncountable = [
  "Acronym",
  "Abbreviation",
  "ProperNoun",
  "Uncountable",
  "Possessive",
  "Pronoun",
  "Activity",
  "Honorific",
  "Month"
];
var setPluralSingular = function(term) {
  if (!term.tags.has("Noun") || term.tags.has("Plural") || term.tags.has("Singular")) {
    return;
  }
  if (uncountable.find((tag) => term.tags.has(tag))) {
    return;
  }
  if (looksPlural_default(term.normal)) {
    _fastTag_default(term, "Plural", "3-plural-guess");
  } else {
    _fastTag_default(term, "Singular", "3-singular-guess");
  }
};
var setTense = function(term) {
  const tags = term.tags;
  if (tags.has("Verb") && tags.size === 1) {
    const guess = getTense_default(term.normal);
    if (guess) {
      _fastTag_default(term, guess, "3-verb-tense-guess");
      if (guess === "Infinitive" || guess === "Gerund") {
        _fastTag_default(term, "PresentTense", "3-verb-tense-guess");
      }
    }
  }
};
var fillTags = function(terms, i3, model5) {
  const term = terms[i3];
  if (term.frozen === true) {
    return;
  }
  let remaining = term.tags.size;
  for (const tag of term.tags) {
    if (remaining === 0) {
      break;
    }
    remaining -= 1;
    const parents = model5.one.tagSet[tag]?.parents;
    if (parents) {
      if (debug_default.tags) {
        _fastTag_default(term, parents, ` -inferred by #${tag}`);
      } else {
        for (let k2 = 0;k2 < parents.length; k2 += 1) {
          if (!term.tags.has(parents[k2])) {
            term.tags.add(parents[k2]);
          }
        }
      }
    }
  }
  setPluralSingular(term);
  setTense(term, model5);
};
var _fillTags_default = fillTags;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/2nd-pass/01-case.js
var titleCase2 = /^\p{Lu}[\p{Ll}'’]/u;
var hasNumber = /[0-9]/;
var notProper = ["Date", "Month", "WeekDay", "Unit", "Expression"];
var hasIVX = /[IVX]/;
var romanNumeral = /^[IVXLCDM]{2,}$/;
var romanNumValid = /^M{0,4}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
var nope = {
  li: true,
  dc: true,
  md: true,
  dm: true,
  ml: true
};
var checkCase = function(terms, i3, model5) {
  const term = terms[i3];
  term.index ||= [0, 0];
  const index3 = term.index[1];
  const str = term.text || "";
  if (index3 !== 0 && titleCase2.test(str) === true && hasNumber.test(str) === false) {
    if (notProper.find((tag) => term.tags.has(tag))) {
      return null;
    }
    if (i3 === 0 && term.tags.has("Gerund") && terms[i3 + 1]?.tags.has("Determiner")) {
      return null;
    }
    if (/["']$/.test(term.pre)) {
      return null;
    }
    if (term.normal === "the") {
      return null;
    }
    _fillTags_default(terms, i3, model5);
    if (!term.tags.has("Noun") && !term.frozen) {
      term.tags.clear();
    }
    _fastTag_default(term, "ProperNoun", "2-titlecase");
    return true;
  }
  if (str.length >= 2 && romanNumeral.test(str) && hasIVX.test(str) && romanNumValid.test(str) && !nope[term.normal]) {
    _fastTag_default(term, "RomanNumeral", "2-xvii");
    return true;
  }
  return null;
};
var _01_case_default = checkCase;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/2nd-pass/02-suffix.js
var suffixLoop2 = function(str = "", suffixes4 = []) {
  const len = str.length;
  let max2 = 7;
  if (len <= max2) {
    max2 = len - 1;
  }
  for (let i3 = max2;i3 > 1; i3 -= 1) {
    const suffix2 = str.substring(len - i3, len);
    if (Object.hasOwn(suffixes4[suffix2.length], suffix2) === true) {
      const tag = suffixes4[suffix2.length][suffix2];
      return tag;
    }
  }
  return null;
};
var tagBySuffix = function(terms, i3, model5) {
  const term = terms[i3];
  if (term.tags.size === 0) {
    let tag = suffixLoop2(term.normal, model5.two.suffixPatterns);
    if (tag !== null) {
      _fastTag_default(term, tag, "2-suffix");
      term.confidence = 0.7;
      return true;
    }
    if (term.implicit) {
      tag = suffixLoop2(term.implicit, model5.two.suffixPatterns);
      if (tag !== null) {
        _fastTag_default(term, tag, "2-implicit-suffix");
        term.confidence = 0.7;
        return true;
      }
    }
  }
  return null;
};
var _02_suffix_default = tagBySuffix;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/2nd-pass/03-regex.js
var hasApostrophe = /['‘’‛‵′`´]/;
var doRegs = function(str, regs) {
  for (let i3 = 0;i3 < regs.length; i3 += 1) {
    if (regs[i3][0].test(str) === true) {
      return regs[i3];
    }
  }
  return null;
};
var doEndsWith = function(str = "", byEnd2) {
  const char = str[str.length - 1];
  if (Object.hasOwn(byEnd2, char) === true) {
    const regs = byEnd2[char] || [];
    for (let r2 = 0;r2 < regs.length; r2 += 1) {
      if (regs[r2][0].test(str) === true) {
        return regs[r2];
      }
    }
  }
  return null;
};
var checkRegex = function(terms, i3, model5, world2) {
  const setTag2 = world2.methods.one.setTag;
  const { regexText, regexNormal, regexNumbers, endsWith } = model5.two;
  const term = terms[i3];
  const normal = term.machine || term.normal;
  let text = term.implicit || term.text;
  if (hasApostrophe.test(term.post) && !hasApostrophe.test(term.pre)) {
    text += term.post.trim();
  }
  let arr = doRegs(text, regexText) || doRegs(normal, regexNormal);
  if (!arr && term.tags.size === 0 && normal !== term.normal) {
    arr = doRegs(term.normal, regexNormal);
  }
  if (!arr && /[0-9]/.test(normal)) {
    arr = doRegs(normal, regexNumbers);
  }
  if (!arr && term.tags.size === 0) {
    arr = doEndsWith(normal, endsWith);
  }
  if (arr) {
    setTag2([term], arr[1], world2, null, `2-regex-'${arr[2] || arr[0]}'`);
    term.confidence = 0.6;
    return true;
  }
  return null;
};
var _03_regex_default = checkRegex;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/2nd-pass/04-prefix.js
var prefixLoop = function(str = "", prefixes = []) {
  const len = str.length;
  let max2 = 7;
  if (max2 > len - 3) {
    max2 = len - 3;
  }
  for (let i3 = max2;i3 > 2; i3 -= 1) {
    const prefix4 = str.substring(0, i3);
    if (Object.hasOwn(prefixes[prefix4.length], prefix4) === true) {
      const tag = prefixes[prefix4.length][prefix4];
      return tag;
    }
  }
  return null;
};
var checkPrefix = function(terms, i3, model5) {
  const term = terms[i3];
  if (term.tags.size === 0) {
    const tag = prefixLoop(term.normal, model5.two.prefixPatterns);
    if (tag !== null) {
      _fastTag_default(term, tag, "2-prefix");
      term.confidence = 0.5;
      return true;
    }
  }
  return null;
};
var _04_prefix_default = checkPrefix;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/2nd-pass/05-year.js
var min = 1400;
var max2 = 2100;
var dateWords = new Set([
  "in",
  "on",
  "by",
  "until",
  "for",
  "to",
  "during",
  "throughout",
  "through",
  "within",
  "before",
  "after",
  "of",
  "this",
  "next",
  "last",
  "circa",
  "around",
  "post",
  "pre",
  "budget",
  "classic",
  "plan",
  "may"
]);
var seemsGood = function(term) {
  if (!term) {
    return false;
  }
  const str = term.normal || term.implicit;
  if (dateWords.has(str)) {
    return true;
  }
  if (term.tags.has("Date") || term.tags.has("Month") || term.tags.has("WeekDay") || term.tags.has("Year")) {
    return true;
  }
  if (term.tags.has("ProperNoun")) {
    return true;
  }
  return false;
};
var seemsOkay = function(term) {
  if (!term) {
    return false;
  }
  if (term.tags.has("Ordinal")) {
    return true;
  }
  if (term.tags.has("Cardinal") && term.normal.length < 3) {
    return true;
  }
  if (term.normal === "is" || term.normal === "was") {
    return true;
  }
  return false;
};
var seemsFine = function(term) {
  return term && (term.tags.has("Date") || term.tags.has("Month") || term.tags.has("WeekDay") || term.tags.has("Year"));
};
var tagYear = function(terms, i3) {
  const term = terms[i3];
  if (term.tags.has("NumericValue") && term.tags.has("Cardinal") && term.normal.length === 4) {
    const num = Number(term.normal);
    if (num && !isNaN(num)) {
      if (num > min && num < max2) {
        const lastTerm = terms[i3 - 1];
        const nextTerm = terms[i3 + 1];
        if (seemsGood(lastTerm) || seemsGood(nextTerm)) {
          return _fastTag_default(term, "Year", "2-tagYear");
        }
        if (num >= 1920 && num < 2025) {
          if (seemsOkay(lastTerm) || seemsOkay(nextTerm)) {
            return _fastTag_default(term, "Year", "2-tagYear-close");
          }
          if (seemsFine(terms[i3 - 2]) || seemsFine(terms[i3 + 2])) {
            return _fastTag_default(term, "Year", "2-tagYear-far");
          }
          if (lastTerm && (lastTerm.tags.has("Determiner") || lastTerm.tags.has("Possessive"))) {
            if (nextTerm && nextTerm.tags.has("Noun") && !nextTerm.tags.has("Plural")) {
              return _fastTag_default(term, "Year", "2-tagYear-noun");
            }
          }
        }
      }
    }
  }
  return null;
};
var _05_year_default = tagYear;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/07-verb-type.js
var verbType = function(terms, i3, model5, world2) {
  const setTag2 = world2.methods.one.setTag;
  const term = terms[i3];
  const types = ["PastTense", "PresentTense", "Auxiliary", "Modal", "Particle"];
  if (term.tags.has("Verb")) {
    const type = types.find((typ) => term.tags.has(typ));
    if (!type) {
      setTag2([term], "Infinitive", world2, null, `2-verb-type''`);
    }
  }
};
var _07_verb_type_default = verbType;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/01-acronym.js
var oneLetterAcronym2 = /^[A-Z]('s|,)?$/;
var isUpperCase = /^[A-Z-]+$/;
var upperThenS = /^[A-Z]+s$/;
var periodAcronym2 = /^([A-Z]\.)+[A-Z]?,?$/;
var noPeriodAcronym2 = /^[A-Z]{2,}('s|,)?$/;
var lowerCaseAcronym2 = /^([a-z]\.)+[a-z]\.?$/;
var oneLetterWord = {
  I: true,
  A: true
};
var places = {
  la: true,
  ny: true,
  us: true,
  dc: true,
  gb: true,
  uk: true
};
var isNoPeriodAcronym = function(term, model5) {
  let str = term.text;
  if (isUpperCase.test(str) === false) {
    if (str.length > 3 && upperThenS.test(str) === true) {
      str = str.replace(/s$/, "");
    } else {
      return false;
    }
  } else if (Object.hasOwn(places, term.normal) === true) {
    return true;
  }
  if (str.length > 5) {
    return false;
  }
  if (Object.hasOwn(oneLetterWord, str)) {
    return false;
  }
  if (Object.hasOwn(model5.one.lexicon, term.normal)) {
    return false;
  }
  if (periodAcronym2.test(str) === true) {
    return true;
  }
  if (lowerCaseAcronym2.test(str) === true) {
    return true;
  }
  if (oneLetterAcronym2.test(str) === true) {
    return true;
  }
  if (noPeriodAcronym2.test(str) === true) {
    return true;
  }
  return false;
};
var isAcronym3 = function(terms, i3, model5) {
  const term = terms[i3];
  if (term.tags.has("RomanNumeral") || term.tags.has("Acronym") || term.frozen) {
    return null;
  }
  if (isNoPeriodAcronym(term, model5)) {
    term.tags.clear();
    _fastTag_default(term, ["Acronym", "Noun"], "3-no-period-acronym");
    if (places[term.normal] === true) {
      _fastTag_default(term, "Place", "3-place-acronym");
    }
    if (upperThenS.test(term.text) === true) {
      _fastTag_default(term, "Plural", "3-plural-acronym");
    }
    return true;
  }
  if (!Object.hasOwn(oneLetterWord, term.text) && oneLetterAcronym2.test(term.text)) {
    term.tags.clear();
    _fastTag_default(term, ["Acronym", "Noun"], "3-one-letter-acronym");
    return true;
  }
  if (term.tags.has("Organization") && term.text.length <= 3) {
    _fastTag_default(term, "Acronym", "3-org-acronym");
    return true;
  }
  if (term.tags.has("Organization") && isUpperCase.test(term.text) && term.text.length <= 6) {
    _fastTag_default(term, "Acronym", "3-titlecase-acronym");
    return true;
  }
  return null;
};
var _01_acronym_default = isAcronym3;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/02-neighbours.js
var lookAtWord = function(term, words) {
  if (!term) {
    return null;
  }
  const found = words.find((a2) => term.normal === a2[0]);
  if (found) {
    return found[1];
  }
  return null;
};
var lookAtTag = function(term, tags) {
  if (!term) {
    return null;
  }
  const found = tags.find((a2) => term.tags.has(a2[0]));
  if (found) {
    return found[1];
  }
  return null;
};
var neighbours = function(terms, i3, model5) {
  const { leftTags, leftWords, rightWords, rightTags } = model5.two.neighbours;
  const term = terms[i3];
  if (term.tags.size === 0) {
    let tag = null;
    tag ||= lookAtWord(terms[i3 - 1], leftWords);
    tag ||= lookAtWord(terms[i3 + 1], rightWords);
    tag ||= lookAtTag(terms[i3 - 1], leftTags);
    tag ||= lookAtTag(terms[i3 + 1], rightTags);
    if (tag) {
      _fastTag_default(term, tag, "3-[neighbour]");
      _fillTags_default(terms, i3, model5);
      terms[i3].confidence = 0.2;
      return true;
    }
  }
  return null;
};
var _02_neighbours_default = neighbours;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/03-orgWords.js
var isTitleCase3 = (str) => /^\p{Lu}[\p{Ll}'’]/u.test(str);
var isOrg = function(term, i3, yelling) {
  if (!term) {
    return false;
  }
  if (term.tags.has("FirstName") || term.tags.has("Place")) {
    return false;
  }
  if (term.tags.has("ProperNoun") || term.tags.has("Organization") || term.tags.has("Acronym")) {
    return true;
  }
  if (!yelling && isTitleCase3(term.text)) {
    if (i3 === 0) {
      return term.tags.has("Singular");
    }
    return true;
  }
  return false;
};
var tagOrgs = function(terms, i3, world2, yelling) {
  const orgWords = world2.model.two.orgWords;
  const setTag2 = world2.methods.one.setTag;
  const term = terms[i3];
  const str = term.machine || term.normal;
  if (orgWords[str] === true && isOrg(terms[i3 - 1], i3 - 1, yelling)) {
    setTag2([terms[i3]], "Organization", world2, null, "3-[org-word]");
    for (let t3 = i3;t3 >= 0; t3 -= 1) {
      if (isOrg(terms[t3], t3, yelling)) {
        setTag2([terms[t3]], "Organization", world2, null, "3-[org-word]");
      } else {
        break;
      }
    }
  }
  return null;
};
var _03_orgWords_default = tagOrgs;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/04-placeWords.js
var isTitleCase4 = (str) => /^\p{Lu}[\p{Ll}'’]/u.test(str);
var isPossessive = /'s$/;
var placeCont = new Set([
  "athletic",
  "city",
  "community",
  "eastern",
  "federal",
  "financial",
  "great",
  "historic",
  "historical",
  "local",
  "memorial",
  "municipal",
  "national",
  "northern",
  "provincial",
  "southern",
  "state",
  "western",
  "spring",
  "pine",
  "sunset",
  "view",
  "oak",
  "maple",
  "spruce",
  "cedar",
  "willow"
]);
var noBefore = new Set(["center", "centre", "way", "range", "bar", "bridge", "field", "pit"]);
var isPlace = function(term, i3, yelling) {
  if (!term) {
    return false;
  }
  const tags = term.tags;
  if (tags.has("Organization") || tags.has("Possessive") || isPossessive.test(term.normal)) {
    return false;
  }
  if (tags.has("ProperNoun") || tags.has("Place")) {
    return true;
  }
  if (!yelling && isTitleCase4(term.text)) {
    if (i3 === 0) {
      return tags.has("Singular");
    }
    return true;
  }
  return false;
};
var tagOrgs2 = function(terms, i3, world2, yelling) {
  const placeWords = world2.model.two.placeWords;
  const setTag2 = world2.methods.one.setTag;
  const term = terms[i3];
  const str = term.machine || term.normal;
  if (placeWords[str] === true) {
    for (let n3 = i3 - 1;n3 >= 0; n3 -= 1) {
      if (placeCont.has(terms[n3].normal)) {
        continue;
      }
      if (isPlace(terms[n3], n3, yelling)) {
        setTag2(terms.slice(n3, i3 + 1), "Place", world2, null, "3-[place-of-foo]");
        continue;
      }
      break;
    }
    if (noBefore.has(str)) {
      return false;
    }
    for (let n3 = i3 + 1;n3 < terms.length; n3 += 1) {
      if (isPlace(terms[n3], n3, yelling)) {
        setTag2(terms.slice(i3, n3 + 1), "Place", world2, null, "3-[foo-place]");
        return true;
      }
      if (terms[n3].normal === "of" || placeCont.has(terms[n3].normal)) {
        continue;
      }
      break;
    }
  }
  return null;
};
var _04_placeWords_default = tagOrgs2;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/05-fallback.js
var nounFallback = function(terms, i3, model5) {
  let isEmpty = false;
  const tags = terms[i3].tags;
  if (tags.size === 0) {
    isEmpty = true;
  } else if (tags.size === 1) {
    if (tags.has("Hyphenated") || tags.has("HashTag") || tags.has("Prefix") || tags.has("SlashedTerm")) {
      isEmpty = true;
    }
  }
  if (isEmpty) {
    _fastTag_default(terms[i3], "Noun", "3-[fallback]");
    _fillTags_default(terms, i3, model5);
    terms[i3].confidence = 0.1;
  }
};
var _05_fallback_default = nounFallback;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/_adhoc.js
var isTitleCase5 = /^[A-Z][a-z]/;
var isCapital = (terms, i3) => {
  if (terms[i3].tags.has("ProperNoun") && isTitleCase5.test(terms[i3].text)) {
    return "Noun";
  }
  return null;
};
var isAlone = (terms, i3, tag) => {
  if (i3 === 0 && !terms[1]) {
    return tag;
  }
  return null;
};
var isEndNoun = function(terms, i3) {
  if (!terms[i3 + 1] && terms[i3 - 1] && terms[i3 - 1].tags.has("Determiner")) {
    return "Noun";
  }
  return null;
};
var isStart = function(terms, i3, tag) {
  if (i3 === 0 && terms.length > 3) {
    return tag;
  }
  return null;
};
var adhoc = {
  "Adj|Gerund": (terms, i3) => {
    return isCapital(terms, i3);
  },
  "Adj|Noun": (terms, i3) => {
    return isCapital(terms, i3) || isEndNoun(terms, i3);
  },
  "Actor|Verb": (terms, i3) => {
    return isCapital(terms, i3);
  },
  "Adj|Past": (terms, i3) => {
    return isCapital(terms, i3);
  },
  "Adj|Present": (terms, i3) => {
    return isCapital(terms, i3);
  },
  "Noun|Gerund": (terms, i3) => {
    return isCapital(terms, i3);
  },
  "Noun|Verb": (terms, i3) => {
    return i3 > 0 && isCapital(terms, i3) || isAlone(terms, i3, "Infinitive");
  },
  "Plural|Verb": (terms, i3) => {
    return isCapital(terms, i3) || isAlone(terms, i3, "PresentTense") || isStart(terms, i3, "Plural");
  },
  "Person|Noun": (terms, i3) => {
    return isCapital(terms, i3);
  },
  "Person|Verb": (terms, i3) => {
    if (i3 !== 0) {
      return isCapital(terms, i3);
    }
    return null;
  },
  "Person|Adj": (terms, i3) => {
    if (i3 === 0 && terms.length > 1) {
      return "Person";
    }
    return isCapital(terms, i3) ? "Person" : null;
  }
};
var _adhoc_default = adhoc;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/06-switches.js
var prefix4 = /^(under|over|mis|re|un|dis|semi)-?/;
var checkWord = (term, obj) => {
  if (!term || !obj) {
    return null;
  }
  const str = term.normal || term.implicit;
  let found = null;
  if (Object.hasOwn(obj, str)) {
    found = obj[str];
  }
  if (found && debug_default.tags) {
    console.log(`
  \x1B[2m\x1B[3m     ↓ - '${str}' \x1B[0m`);
  }
  return found;
};
var checkTag = (term, obj = {}, tagSet) => {
  if (!term || !obj) {
    return null;
  }
  let found;
  let best = -1;
  for (const tag of term.tags) {
    if (obj[tag]) {
      const rank = tagSet[tag] ? tagSet[tag].parents.length : 0;
      if (rank > best) {
        found = tag;
        best = rank;
      }
    }
  }
  if (found && debug_default.tags) {
    console.log(`  \x1B[2m\x1B[3m      ↓ - '${term.normal || term.implicit}' (#${found})  \x1B[0m`);
  }
  found = obj[found];
  return found;
};
var pickTag = function(terms, i3, clues5, model5) {
  if (!clues5) {
    return null;
  }
  let beforeIndex = i3 - 1;
  const previousTerm = terms[beforeIndex];
  if (previousTerm && previousTerm.text === "also") {
    beforeIndex = Math.max(0, i3 - 2);
  }
  const tagSet = model5.one.tagSet;
  let tag = checkWord(terms[i3 + 1], clues5.afterWords);
  tag ||= checkWord(terms[beforeIndex], clues5.beforeWords);
  tag ||= checkTag(terms[beforeIndex], clues5.beforeTags, tagSet);
  tag ||= checkTag(terms[i3 + 1], clues5.afterTags, tagSet);
  return tag;
};
var doSwitches = function(terms, i3, world2) {
  const term = terms[i3];
  if (!term.switch) {
    return;
  }
  const model5 = world2.model;
  const setTag2 = world2.methods.one.setTag;
  const { switches: switches2, clues: clues5 } = model5.two;
  let str = term.normal || term.implicit || "";
  if (prefix4.test(str) && !switches2[str]) {
    str = str.replace(prefix4, "");
  }
  const form = term.switch;
  if (term.tags.has("Acronym") || term.tags.has("PhrasalVerb")) {
    return;
  }
  let tag = pickTag(terms, i3, clues5[form], model5);
  if (_adhoc_default[form]) {
    tag = _adhoc_default[form](terms, i3) || tag;
  }
  if (form === "Person|Noun" && tag === "Singular" && looksPlural_default(str)) {
    tag = "Plural";
  }
  if (tag) {
    setTag2([term], tag, world2, null, `3-[switch] (${form})`);
    _fillTags_default(terms, i3, model5);
  } else if (debug_default.tags) {
    console.log(`
 -> X  - '${str}'  : (${form})  `);
  }
};
var _06_switches_default = doSwitches;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/08-imperative.js
var beside = {
  there: true,
  this: true,
  it: true,
  him: true,
  her: true,
  us: true
};
var imperative = function(terms, world2) {
  const setTag2 = world2.methods.one.setTag;
  const t3 = terms[0];
  const next = terms[1];
  const goTo = t3.normal === "go" && next?.normal === "to" && terms.length >= 3;
  const keepIt = t3.normal === "keep" && next?.normal === "it" && terms[2]?.tags.has("Adjective");
  if (goTo || keepIt) {
    setTag2([t3], "Imperative", world2, null, "3-[imperative]");
    return;
  }
  const multiWords = world2.model.one._multiCache || {};
  const isRight = t3.switch === "Noun|Verb" || t3.tags.has("Infinitive");
  if (isRight && terms.length >= 2) {
    if (terms.length < 4 && !beside[terms[1].normal]) {
      return;
    }
    if (!t3.tags.has("PhrasalVerb") && Object.hasOwn(multiWords, t3.normal)) {
      return;
    }
    const nextNoun = terms[1].tags.has("Noun") || terms[1].tags.has("Determiner");
    if (nextNoun) {
      const soonVerb = terms.slice(1, 3).some((term) => term.tags.has("Verb"));
      if (!soonVerb || t3.tags.has("#PhrasalVerb")) {
        setTag2([t3], "Imperative", world2, null, "3-[imperative]");
      }
    }
  }
};
var _08_imperative_default = imperative;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/3rd-pass/09-first-word.js
var reason = "3-[first-word]";
var expressions = {
  beforeAdj: new Set(["well", "so", "okay", "now"]),
  withComma: new Set(["shoot", "say", "like"])
};
var firstWord = function(terms, world2) {
  const setTag2 = world2.methods.one.setTag;
  const str = terms[0].normal;
  if (expressions.beforeAdj.has(str)) {
    if (terms[1] && !terms[1].tags.has("Adjective")) {
      setTag2([terms[0]], "Expression", world2, null, reason);
    }
    if (terms.length === 1) {
      setTag2([terms[0]], "Expression", world2, null, reason);
    }
  }
  if (expressions.withComma.has(str)) {
    if (/,/.test(terms[0].post)) {
      setTag2([terms[0]], "Expression", world2, null, reason);
    }
  }
};
var _09_first_word_default = firstWord;

// node_modules/compromise/src/2-two/preTagger/compute/tagger/index.js
var ignoreCase = function(terms) {
  if (terms.filter((t3) => !t3.tags.has("ProperNoun")).length <= 3) {
    return false;
  }
  const lowerCase = /^[a-z]/;
  return terms.every((t3) => !lowerCase.test(t3.text));
};
var firstPass = function(docs, model5, world2) {
  docs.forEach((terms) => {
    _01_colons_default(terms, 0, model5, world2);
  });
};
var secondPass = function(terms, model5, world2, isYelling) {
  for (let i3 = 0;i3 < terms.length; i3 += 1) {
    if (terms[i3].frozen === true) {
      continue;
    }
    _00_tagSwitch_default(terms, i3, model5);
    if (isYelling === false) {
      _01_case_default(terms, i3, model5);
    }
    _02_suffix_default(terms, i3, model5);
    _03_regex_default(terms, i3, model5, world2);
    _04_prefix_default(terms, i3, model5);
    _05_year_default(terms, i3, model5);
  }
};
var thirdPass = function(terms, model5, world2, isYelling) {
  for (let i3 = 0;i3 < terms.length; i3 += 1) {
    let found = _01_acronym_default(terms, i3, model5);
    _fillTags_default(terms, i3, model5);
    found ||= _02_neighbours_default(terms, i3, model5);
    found ||= _05_fallback_default(terms, i3, model5);
  }
  for (let i3 = 0;i3 < terms.length; i3 += 1) {
    if (terms[i3].frozen === true) {
      continue;
    }
    _03_orgWords_default(terms, i3, world2, isYelling);
    _04_placeWords_default(terms, i3, world2, isYelling);
    _06_switches_default(terms, i3, world2);
    _07_verb_type_default(terms, i3, model5, world2);
    _02_hyphens_default(terms, i3, model5, world2);
  }
  _08_imperative_default(terms, world2);
  _09_first_word_default(terms, world2);
};
var preTagger = function(view) {
  const { methods: methods17, model: model5, world: world2 } = view;
  const docs = view.docs;
  firstPass(docs, model5, world2);
  const document = methods17.two.quickSplit(docs);
  for (let n3 = 0;n3 < document.length; n3 += 1) {
    const terms = document[n3];
    const isYelling = ignoreCase(terms);
    secondPass(terms, model5, world2, isYelling);
    thirdPass(terms, model5, world2, isYelling);
  }
  return document;
};
var tagger_default2 = preTagger;

// node_modules/compromise/src/2-two/preTagger/compute/root.js
var toRoot = {
  Possessive: (term) => {
    let str = term.machine || term.normal || term.text;
    str = str.replace(/'s$/, "");
    return str;
  },
  Plural: (term, world2) => {
    const str = term.machine || term.normal || term.text;
    return world2.methods.two.transform.noun.toSingular(str, world2.model);
  },
  Copula: () => {
    return "is";
  },
  PastTense: (term, world2) => {
    const str = term.machine || term.normal || term.text;
    return world2.methods.two.transform.verb.toInfinitive(str, world2.model, "PastTense");
  },
  Gerund: (term, world2) => {
    const str = term.machine || term.normal || term.text;
    return world2.methods.two.transform.verb.toInfinitive(str, world2.model, "Gerund");
  },
  PresentTense: (term, world2) => {
    const str = term.machine || term.normal || term.text;
    if (term.tags.has("Infinitive")) {
      return str;
    }
    return world2.methods.two.transform.verb.toInfinitive(str, world2.model, "PresentTense");
  },
  Comparative: (term, world2) => {
    const str = term.machine || term.normal || term.text;
    return world2.methods.two.transform.adjective.fromComparative(str, world2.model);
  },
  Superlative: (term, world2) => {
    const str = term.machine || term.normal || term.text;
    return world2.methods.two.transform.adjective.fromSuperlative(str, world2.model);
  },
  Adverb: (term, world2) => {
    const { fromAdverb } = world2.methods.two.transform.adjective;
    const str = term.machine || term.normal || term.text;
    return fromAdverb(str);
  }
};
var getRoot = function(view) {
  const world2 = view.world;
  const keys = Object.keys(toRoot);
  view.docs.forEach((terms) => {
    for (let i3 = 0;i3 < terms.length; i3 += 1) {
      const term = terms[i3];
      for (let k2 = 0;k2 < keys.length; k2 += 1) {
        if (term.tags.has(keys[k2])) {
          const fn = toRoot[keys[k2]];
          const root = fn(term, world2);
          if (term.normal !== root) {
            term.root = root;
          }
          break;
        }
      }
    }
  });
};
var root_default = getRoot;

// node_modules/compromise/src/2-two/preTagger/compute/penn.js
var mapping = {
  Adverb: "RB",
  Comparative: "JJR",
  Superlative: "JJS",
  Adjective: "JJ",
  TO: "Conjunction",
  Modal: "MD",
  Auxiliary: "MD",
  Gerund: "VBG",
  PastTense: "VBD",
  Participle: "VBN",
  PresentTense: "VBZ",
  Infinitive: "VB",
  Particle: "RP",
  Verb: "VB",
  Pronoun: "PRP",
  Cardinal: "CD",
  Conjunction: "CC",
  Determiner: "DT",
  Preposition: "IN",
  QuestionWord: "WP",
  Expression: "UH",
  Possessive: "POS",
  ProperNoun: "NNP",
  Person: "NNP",
  Place: "NNP",
  Organization: "NNP",
  Singular: "NN",
  Plural: "NNS",
  Noun: "NN",
  There: "EX"
};
var toPenn = function(term) {
  if (/^[*/+=<>|~^×÷±≠≤≥]+$/.test(term.text)) {
    return "SYM";
  }
  if (term.text === "$") {
    return "$";
  }
  if (term.text === "£" || term.text === "#") {
    return "#";
  }
  if (term.tags.has("ProperNoun") && term.tags.has("Plural")) {
    return "NNPS";
  }
  if (term.tags.has("Possessive") && term.tags.has("Pronoun")) {
    return "PRP$";
  }
  if (term.normal === "there") {
    return "EX";
  }
  if (term.normal === "to") {
    return "TO";
  }
  const arr = term.tagRank || [];
  for (let i3 = 0;i3 < arr.length; i3 += 1) {
    if (Object.hasOwn(mapping, arr[i3])) {
      return mapping[arr[i3]];
    }
  }
  return null;
};
var pennTag = function(view) {
  view.compute("tagRank");
  view.docs.forEach((terms) => {
    terms.forEach((term) => {
      term.penn = toPenn(term);
    });
  });
};
var penn_default = pennTag;

// node_modules/compromise/src/2-two/preTagger/compute/index.js
var compute_default9 = { preTagger: tagger_default2, root: root_default, penn: penn_default };

// node_modules/compromise/src/2-two/preTagger/tagSet/nouns.js
var entity = [Person, Place, Organization];
var nouns_default3 = {
  Noun: {
    not: [V, JJ, RB, Value, Det]
  },
  Singular: {
    is: NN,
    not: [NNS, Uncountable]
  },
  ProperNoun: {
    is: NN,
    alias: "Prop"
  },
  Person: {
    is: NNs,
    also: [NNP],
    not: [Place, Organization, Date]
  },
  FirstName: {
    is: Person
  },
  MaleName: {
    is: FirstName,
    not: [FemaleName, LastName]
  },
  FemaleName: {
    is: FirstName,
    not: [MaleName, LastName]
  },
  LastName: {
    is: Person,
    not: [FirstName]
  },
  Honorific: {
    is: Person,
    not: [FirstName, LastName, Value],
    alias: "Hon"
  },
  Place: {
    is: NNs,
    not: [Person, Organization]
  },
  Country: {
    is: Place,
    also: [NNP],
    not: [City]
  },
  City: {
    is: Place,
    also: [NNP],
    not: [Country]
  },
  Region: {
    is: Place,
    also: [NNP]
  },
  Address: {
    alias: "Addr"
  },
  Organization: {
    is: NNP,
    not: [Person, Place],
    alias: "Org"
  },
  SportsTeam: {
    is: Organization
  },
  School: {
    is: Organization
  },
  Company: {
    is: Organization
  },
  Plural: {
    is: NN,
    not: [NNs, Uncountable]
  },
  Uncountable: {
    is: NN
  },
  Pronoun: {
    is: NN,
    not: entity
  },
  Actor: {
    is: NN,
    not: [Place, Organization]
  },
  Activity: {
    is: NN,
    not: [Person, Place]
  },
  Unit: {
    is: NN,
    not: entity
  },
  Demonym: {
    is: NN,
    also: [NNP],
    not: entity
  },
  Possessive: {
    is: NN,
    alias: "Poss"
  },
  Reflexive: {
    is: PRP
  }
};

// node_modules/compromise/src/2-two/preTagger/tagSet/verbs.js
var verbs_default2 = {
  Verb: {
    not: [NN, JJ, RB, Value, Expression],
    alias: "Vb"
  },
  PresentTense: {
    is: V,
    not: [VBD, Fut],
    alias: "Pres"
  },
  Infinitive: {
    is: Pres,
    not: [VBG],
    alias: "Inf"
  },
  Imperative: {
    is: V,
    not: [VBD, VBG, Cop],
    alias: "Imp"
  },
  Gerund: {
    is: Pres,
    not: [Cop],
    alias: "Ger"
  },
  PastTense: {
    is: V,
    not: [Pres, VBG, Fut],
    alias: "Past"
  },
  FutureTense: {
    is: V,
    not: [Pres, VBD],
    alias: "Fut"
  },
  Copula: {
    is: V
  },
  Modal: {
    is: V,
    not: [VB]
  },
  Participle: {
    is: VBD
  },
  Auxiliary: {
    is: V,
    not: [VBD, Pres, VBG, Conj],
    alias: "Aux"
  },
  PhrasalVerb: {
    is: V,
    alias: "Phrasal"
  },
  Particle: {
    is: PhrasalVerb,
    not: [VBD, Pres, Cop, VBG]
  },
  Passive: {
    is: V
  }
};

// node_modules/compromise/src/2-two/preTagger/tagSet/values.js
var values_default = {
  Value: {
    not: [V, JJ, RB],
    alias: "Val"
  },
  Ordinal: {
    is: Value,
    not: [Cardinal]
  },
  Cardinal: {
    is: Value,
    not: [Ordinal]
  },
  Fraction: {
    is: Value,
    not: [NN]
  },
  Multiple: {
    is: TextValue
  },
  RomanNumeral: {
    is: Cardinal
  },
  TextValue: {
    is: Value,
    not: [NumericValue, RomanNumeral]
  },
  NumericValue: {
    is: Value,
    not: [RomanNumeral],
    alias: "Numeric"
  },
  Money: {
    is: Cardinal
  },
  Percent: {
    is: Value
  }
};

// node_modules/compromise/src/2-two/preTagger/tagSet/dates.js
var dates_default = {
  Date: {
    not: [V, RB, JJ]
  },
  Month: {
    is: Date,
    also: [NN],
    not: [WeekDay, Year, FinancialQuarter, Season, Time, Timezone]
  },
  WeekDay: {
    is: Date,
    also: [NN],
    not: [Year, FinancialQuarter, Season, Time, Timezone]
  },
  Year: {
    is: Date,
    not: [RomanNumeral, FinancialQuarter, Season, Time, Timezone]
  },
  FinancialQuarter: {
    is: Date,
    not: [Fraction, Season, Time, Timezone]
  },
  Holiday: {
    is: Date,
    also: [NN]
  },
  Season: {
    is: Date,
    not: [Time, Timezone]
  },
  Timezone: {
    is: Date,
    also: [NN],
    not: [NNP]
  },
  Time: {
    is: Date,
    not: [AtMention, Timezone]
  },
  Duration: {
    is: Date,
    also: [NN]
  }
};

// node_modules/compromise/src/2-two/preTagger/tagSet/misc.js
var anything = [NN, V, JJ, RB, Value, QuestionWord];
var misc_default3 = {
  Adjective: {
    not: [NN, V, RB, Value],
    alias: "Adj"
  },
  Comparable: {
    is: JJ
  },
  Comparative: {
    is: JJ
  },
  Superlative: {
    is: JJ,
    not: [JJR]
  },
  NumberRange: {},
  Adverb: {
    not: [NN, V, JJ, Value],
    alias: "Adv"
  },
  Determiner: {
    not: [NN, V, JJ, RB, QuestionWord, Conj],
    alias: "Det"
  },
  Connector: {
    not: [NN, V, JJ, RB, QuestionWord, Det]
  },
  Conjunction: {
    is: Connector,
    not: anything.concat([IN]),
    alias: "Conj"
  },
  Preposition: {
    is: Connector,
    not: [NN, V, JJ, RB, QuestionWord, Det, Conj],
    alias: "Prep"
  },
  QuestionWord: {
    not: [Det]
  },
  Currency: {
    is: NN
  },
  Expression: {
    not: [NN, JJ, V, RB],
    alias: "Expr"
  },
  Abbreviation: {
    alias: "Abbr"
  },
  Url: {
    not: [HashTag, V, JJ, Value, SlashedTerm, Email, PhoneNumber, AtMention, Emoji, Emoticon]
  },
  PhoneNumber: {
    not: [HashTag, V, JJ, Value, AtMention, Emoji, Emoticon]
  },
  HashTag: {},
  AtMention: {
    is: NN,
    not: [HashTag, Emoji, Emoticon]
  },
  Emoji: {
    not: [HashTag, V, JJ, Value, Emoticon]
  },
  Emoticon: {
    not: [HashTag, V, JJ, Value, SlashedTerm]
  },
  SlashedTerm: {
    not: [Emoticon, Url, Value]
  },
  Email: {
    not: [HashTag, V, JJ, Value, PhoneNumber, AtMention, Emoji, Emoticon]
  },
  Acronym: {
    not: [RomanNumeral, PRP, Date]
  },
  Negative: {
    not: [NN, JJ, Value, Expression]
  },
  Condition: {
    is: Connector,
    not: [V, JJ, NN, Value]
  },
  There: {
    not: [V, JJ, NN, Value, Conj, IN]
  },
  Prefix: {
    not: [Abbreviation, Acronym, NNP]
  },
  Hyphenated: {}
};

// node_modules/compromise/src/2-two/preTagger/tagSet/index.js
var allTags = { ...nouns_default3, ...verbs_default2, ...values_default, ...dates_default, ...misc_default3 };
var tagSet_default = allTags;

// node_modules/compromise/src/2-two/preTagger/plugin.js
var plugin_default14 = {
  compute: compute_default9,
  methods: methods_default9,
  model: model_default3,
  tags: tagSet_default,
  hooks: ["preTagger"]
};

// node_modules/compromise/src/2-two/contraction-two/api/contract.js
var postPunct = /[,)"';:\-–—.…]/;
var setContraction = function(m2, suffix2) {
  if (!m2.found) {
    return;
  }
  const terms = m2.termList();
  for (let i3 = 0;i3 < terms.length - 1; i3++) {
    const t3 = terms[i3];
    if (postPunct.test(t3.post)) {
      return;
    }
  }
  terms[0].implicit = terms[0].normal;
  terms[0].text += suffix2;
  terms[0].normal += suffix2;
  terms.slice(1).forEach((t3) => {
    t3.implicit = t3.normal;
    t3.text = "";
    t3.normal = "";
  });
  for (let i3 = 0;i3 < terms.length - 1; i3++) {
    terms[i3].post = terms[i3].post.replace(/ /, "");
  }
};
var contract = function() {
  const doc = this.not("@hasContraction");
  let m2 = doc.match("(we|they|you) are");
  setContraction(m2, `'re`);
  m2 = doc.match("(he|she|they|it|we|you) will");
  setContraction(m2, `'ll`);
  m2 = doc.match("(he|she|they|it|we) is");
  setContraction(m2, `'s`);
  m2 = doc.match("#Person is");
  setContraction(m2, `'s`);
  m2 = doc.match("#Person would");
  setContraction(m2, `'d`);
  m2 = doc.match("(is|was|had|would|should|could|do|does|have|has|can) not");
  setContraction(m2, `n't`);
  m2 = doc.match("(i|we|they) have");
  setContraction(m2, `'ve`);
  m2 = doc.match("(would|should|could) have");
  setContraction(m2, `'ve`);
  m2 = doc.match("i am");
  setContraction(m2, `'m`);
  m2 = doc.match("going to");
  return this;
};
var contract_default = contract;

// node_modules/compromise/src/2-two/contraction-two/api/index.js
var titleCase3 = /^\p{Lu}[\p{Ll}'’]/u;
var toTitleCase3 = function(str = "") {
  str = str.replace(/^ *[a-z\u00C0-\u00FF]/, (x) => x.toUpperCase());
  return str;
};
var api3 = function(View2) {

  class Contractions extends View2 {
    constructor(document, pointer, groups) {
      super(document, pointer, groups);
      this.viewType = "Contraction";
    }
    expand() {
      this.docs.forEach((terms) => {
        const isTitleCase6 = titleCase3.test(terms[0].text);
        terms.forEach((t3, i3) => {
          t3.text = t3.implicit || "";
          delete t3.implicit;
          if (i3 < terms.length - 1 && t3.post === "") {
            t3.post += " ";
          }
          t3.dirty = true;
        });
        if (isTitleCase6) {
          terms[0].text = toTitleCase3(terms[0].text);
        }
      });
      this.compute("normal");
      return this;
    }
  }
  View2.prototype.contractions = function() {
    const m2 = this.match("@hasContraction+");
    return new Contractions(this.document, m2.pointer);
  };
  View2.prototype.contract = contract_default;
};
var api_default10 = api3;

// node_modules/compromise/src/2-two/contraction-two/compute/_splice.js
var insertContraction2 = function(document, point, words) {
  const [n3, w] = point;
  if (!words || words.length === 0) {
    return;
  }
  words = words.map((word, i3) => {
    word.implicit = word.text;
    word.machine = word.text;
    word.pre = "";
    word.post = "";
    word.text = "";
    word.normal = "";
    word.index = [n3, w + i3];
    return word;
  });
  if (words[0]) {
    words[0].pre = document[n3][w].pre;
    words[words.length - 1].post = document[n3][w].post;
    words[0].text = document[n3][w].text;
    words[0].normal = document[n3][w].normal;
  }
  document[n3].splice(w, 1, ...words);
};
var _splice_default2 = insertContraction2;

// node_modules/compromise/src/2-two/contraction-two/compute/apostrophe-s.js
var hasContraction3 = /'/;
var hasWords = new Set([
  "been",
  "become"
]);
var isWords = new Set([
  "what",
  "how",
  "when",
  "if",
  "too"
]);
var adjLike = new Set(["too", "also", "enough"]);
var isOrHas = (terms, i3) => {
  for (let o2 = i3 + 1;o2 < terms.length; o2 += 1) {
    const t3 = terms[o2];
    if (hasWords.has(t3.normal)) {
      return "has";
    }
    if (isWords.has(t3.normal)) {
      return "is";
    }
    if (t3.tags.has("Gerund")) {
      return "is";
    }
    if (t3.tags.has("Determiner")) {
      return "is";
    }
    if (t3.tags.has("Adjective")) {
      return "is";
    }
    if (t3.switch === "Adj|Past") {
      if (terms[o2 + 1]) {
        if (adjLike.has(terms[o2 + 1].normal)) {
          return "is";
        }
        if (terms[o2 + 1].tags.has("Preposition")) {
          return "is";
        }
      }
    }
    if (t3.tags.has("PastTense")) {
      if (terms[o2 + 1] && terms[o2 + 1].normal === "for") {
        return "is";
      }
      return "has";
    }
  }
  return "is";
};
var apostropheS = function(terms, i3) {
  const before2 = terms[i3].normal.split(hasContraction3)[0];
  if (before2 === "let") {
    return [before2, "us"];
  }
  if (before2 === "there") {
    const t3 = terms[i3 + 1];
    if (t3 && t3.tags.has("Plural")) {
      return [before2, "are"];
    }
  }
  if (isOrHas(terms, i3) === "has") {
    return [before2, "has"];
  }
  return [before2, "is"];
};
var apostrophe_s_default = apostropheS;

// node_modules/compromise/src/2-two/contraction-two/compute/apostrophe-d.js
var hasContraction4 = /'/;
var hadWords = new Set([
  "better",
  "done",
  "before",
  "it",
  "had"
]);
var wouldWords = new Set([
  "have",
  "be"
]);
var hadOrWould = (terms, i3) => {
  for (let o2 = i3 + 1;o2 < terms.length; o2 += 1) {
    const t3 = terms[o2];
    if (hadWords.has(t3.normal)) {
      return "had";
    }
    if (wouldWords.has(t3.normal)) {
      return "would";
    }
    if (t3.tags.has("PastTense") || t3.switch === "Adj|Past") {
      return "had";
    }
    if (t3.tags.has("PresentTense") || t3.tags.has("Infinitive")) {
      return "would";
    }
    if (t3.tags.has("#Determiner")) {
      return "had";
    }
    if (t3.tags.has("Adjective")) {
      return "would";
    }
  }
  return false;
};
var _apostropheD2 = function(terms, i3) {
  const before2 = terms[i3].normal.split(hasContraction4)[0];
  if (before2 === "how" || before2 === "what") {
    return [before2, "did"];
  }
  if (hadOrWould(terms, i3) === "had") {
    return [before2, "had"];
  }
  return [before2, "would"];
};
var apostrophe_d_default2 = _apostropheD2;

// node_modules/compromise/src/2-two/contraction-two/compute/apostrophe-t.js
var lastNoun = function(terms, i3) {
  for (let n3 = i3 - 1;n3 >= 0; n3 -= 1) {
    if (terms[n3].tags.has("Noun") || terms[n3].tags.has("Pronoun") || terms[n3].tags.has("Plural") || terms[n3].tags.has("Singular")) {
      return terms[n3];
    }
  }
  return null;
};
var apostropheT2 = function(terms, i3) {
  if (terms[i3].normal === "ain't" || terms[i3].normal === "aint") {
    if (terms[i3 + 1] && terms[i3 + 1].normal === "never") {
      return ["have"];
    }
    const noun = lastNoun(terms, i3);
    if (noun) {
      if (noun.normal === "we" || noun.normal === "they") {
        return ["are", "not"];
      }
      if (noun.normal === "i") {
        return ["am", "not"];
      }
      if (noun.tags && noun.tags.has("Plural")) {
        return ["are", "not"];
      }
    }
    return ["is", "not"];
  }
  const before2 = terms[i3].normal.replace(/n't/, "");
  return [before2, "not"];
};
var apostrophe_t_default2 = apostropheT2;

// node_modules/compromise/src/2-two/contraction-two/compute/isPossessive.js
var banList = {
  that: true,
  there: true,
  let: true,
  here: true,
  everywhere: true
};
var beforePossessive = {
  in: true,
  by: true,
  for: true
};
var adjLike2 = new Set(["too", "also", "enough", "about"]);
var nounLike = new Set(["is", "are", "did", "were", "could", "should", "must", "had", "have"]);
var copulas = new Set(["is", "are", "was", "were", "am"]);
var isPossessive2 = (terms, i3) => {
  const term = terms[i3];
  if (Object.hasOwn(banList, term.machine || term.normal)) {
    return false;
  }
  if (term.tags.has("Possessive")) {
    return true;
  }
  if (term.tags.has("QuestionWord")) {
    return false;
  }
  if (term.normal === `he's` || term.normal === `she's`) {
    return false;
  }
  const nextTerm = terms[i3 + 1];
  if (!nextTerm) {
    return true;
  }
  if (term.normal === `it's`) {
    if (nextTerm.tags.has("#Noun")) {
      return true;
    }
    return false;
  }
  if (nextTerm.switch == "Noun|Gerund") {
    const next2 = terms[i3 + 2];
    if (!next2) {
      if (term.tags.has("Actor") || term.tags.has("ProperNoun")) {
        return true;
      }
      return false;
    }
    if (next2.tags.has("Copula")) {
      return true;
    }
    if (next2.normal === "on" || next2.normal === "in") {
      return false;
    }
    return false;
  }
  if (nextTerm.tags.has("Verb")) {
    if (copulas.has(nextTerm.normal)) {
      return true;
    }
    if (nextTerm.tags.has("Infinitive")) {
      return true;
    }
    if (nextTerm.tags.has("Gerund")) {
      return false;
    }
    if (nextTerm.tags.has("PresentTense")) {
      return true;
    }
    return false;
  }
  if (nextTerm.switch === "Adj|Noun") {
    const twoTerm = terms[i3 + 2];
    if (!twoTerm) {
      return false;
    }
    if (nounLike.has(twoTerm.normal)) {
      return true;
    }
    if (adjLike2.has(twoTerm.normal)) {
      return false;
    }
  }
  if (nextTerm.tags.has("Noun")) {
    const nextStr = nextTerm.machine || nextTerm.normal;
    if (nextStr === "here" || nextStr === "there" || nextStr === "everywhere") {
      return false;
    }
    if (nextTerm.tags.has("Possessive")) {
      return false;
    }
    if (nextTerm.tags.has("ProperNoun") && !term.tags.has("ProperNoun")) {
      return false;
    }
    return true;
  }
  if (terms[i3 - 1] && beforePossessive[terms[i3 - 1].normal] === true) {
    return true;
  }
  if (nextTerm.tags.has("Adjective")) {
    const twoTerm = terms[i3 + 2];
    if (!twoTerm) {
      return false;
    }
    if (twoTerm.tags.has("Noun") && !twoTerm.tags.has("Pronoun")) {
      const str = nextTerm.normal;
      if (str === "above" || str === "below" || str === "behind") {
        return false;
      }
      return true;
    }
    if (twoTerm.switch === "Noun|Verb") {
      return true;
    }
    return false;
  }
  if (nextTerm.tags.has("Value")) {
    return true;
  }
  return false;
};
var isPossessive_default = isPossessive2;

// node_modules/compromise/src/2-two/contraction-two/compute/index.js
var byApostrophe2 = /'/;
var reIndex = function(terms) {
  terms.forEach((t3, i3) => {
    if (t3.index) {
      t3.index[1] = i3;
    }
  });
};
var reTag2 = function(terms, view, start2, len) {
  const tmp = view.update();
  tmp.document = [terms];
  let end2 = start2 + len;
  if (start2 > 0) {
    start2 -= 1;
  }
  if (terms[end2]) {
    end2 += 1;
  }
  tmp.ptrs = [[0, start2, end2]];
  tmp.compute(["freeze", "lexicon", "preTagger", "unfreeze"]);
  reIndex(terms);
};
var byEnd2 = {
  d: (terms, i3) => apostrophe_d_default2(terms, i3),
  t: (terms, i3) => apostrophe_t_default2(terms, i3),
  s: (terms, i3, world2) => {
    if (isPossessive_default(terms, i3)) {
      return world2.methods.one.setTag([terms[i3]], "Possessive", world2, null, "2-contraction");
    }
    return apostrophe_s_default(terms, i3);
  }
};
var toDocs2 = function(words, view) {
  const doc = view.fromText(words.join(" "));
  doc.compute("id");
  return doc.docs[0];
};
var contractionTwo = (view) => {
  const { world: world2, document } = view;
  document.forEach((terms, n3) => {
    for (let i3 = terms.length - 1;i3 >= 0; i3 -= 1) {
      if (terms[i3].implicit) {
        continue;
      }
      let after2 = null;
      if (byApostrophe2.test(terms[i3].normal) === true) {
        after2 = terms[i3].normal.split(byApostrophe2)[1];
      }
      let words = null;
      if (Object.hasOwn(byEnd2, after2)) {
        words = byEnd2[after2](terms, i3, world2);
      }
      if (words) {
        words = toDocs2(words, view);
        _splice_default2(document, [n3, i3], words);
        reTag2(document[n3], view, i3, words.length);
        continue;
      }
    }
  });
};
var compute_default10 = { contractionTwo };

// node_modules/compromise/src/2-two/contraction-two/plugin.js
var plugin_default15 = {
  compute: compute_default10,
  api: api_default10,
  hooks: ["contractionTwo"]
};

// node_modules/compromise/src/2-two/postTagger/model/_lib.js
var tags = {
  NN: "Noun",
  Sing: "Singular",
  Plur: "Plural",
  Prop: "ProperNoun",
  Pron: "Pronoun",
  Poss: "Possessive",
  Det: "Determiner",
  Adj: "Adjective",
  Comp: "Comparative",
  Sup: "Superlative",
  Adv: "Adverb",
  V: "Verb",
  Inf: "Infinitive",
  Pres: "PresentTense",
  Past: "PastTense",
  Fut: "FutureTense",
  Ger: "Gerund",
  Part: "Participle",
  Cop: "Copula",
  Aux: "Auxiliary",
  Mod: "Modal",
  Pass: "Passive",
  Imp: "Imperative",
  Neg: "Negative",
  PhrV: "PhrasalVerb",
  Prt: "Particle",
  Prep: "Preposition",
  Conj: "Conjunction",
  QW: "QuestionWord",
  Refl: "Reflexive",
  Pers: "Person",
  First: "FirstName",
  Last: "LastName",
  Org: "Organization",
  Dem: "Demonym",
  Hon: "Honorific",
  Expr: "Expression",
  Card: "Cardinal",
  Ord: "Ordinal",
  Num: "NumericValue",
  TxtNum: "TextValue",
  NumRange: "NumberRange",
  Frac: "Fraction"
};
var expandTags = (value, bare = false) => {
  if (Array.isArray(value)) {
    return value.map((tag) => expandTags(tag, bare));
  }
  if (typeof value !== "string") {
    return value;
  }
  const pattern = bare ? /#?[a-z][a-z0-9]*/gi : /#[a-z][a-z0-9]*/gi;
  return value.replace(pattern, (token) => {
    const prefix5 = token.startsWith("#") ? "#" : "";
    const name = token.slice(prefix5.length);
    return prefix5 + (Object.hasOwn(tags, name) ? tags[name] : name);
  });
};
var _lib_default3 = expandTags;

// node_modules/compromise/src/2-two/postTagger/model/expand-rules.js
var keys = { m: "match", g: "group", t: "tag", r: "reason", n: "notIf", u: "unTag" };
var expandRules = (rules) => {
  rules.forEach((rule) => {
    Object.keys(rule).forEach((key) => {
      rule[key] = _lib_default3(rule[key], key === "t" || key === "u");
      const name = keys[key];
      if (name) {
        rule[name] = rule[key];
        delete rule[key];
      }
    });
  });
  return rules;
};
var expand_rules_default = expandRules;

// node_modules/compromise/src/2-two/postTagger/model/index.js
var adverbAdj = `(dark|bright|flat|light|soft|pale|dead|dim|faux|little|wee|sheer|most|near|good|extra|all)`;
var noLy = "(hard|fast|late|early|high|right|deep|close|direct)";
var infNouns = "(feel|sense|process|rush|side|bomb|bully|challenge|cover|crush|dump|exchange|flow|function|issue|lecture|limit|march|process)";
var notIf2 = "(i|we|they)";
var companySuffix = "(inc|ltd|llc|co|corp|corporation|company|limited)";
var noun = "(#NN && !#Poss && !@hasComma)";
var modifiers = "(#Det|#Poss)? #Adv+? #Adj+?";
var subject = `${modifiers} ${noun}+`;
var predicate = "#Adv+? not? (#V && !#Ger && !#Prt)";
var rules = [
  { m: "got (#Past|#Part)", t: "Pass", r: "got-pass" },
  ...["were", "was", "is", "are", "am"].map((word) => ({
    m: `${word} (#Past|#Part)`,
    t: "Pass",
    r: `${word}-pass`
  })),
  { m: "(was|were|is|are|am) being (#Past|#Part)", t: "Pass", r: "being-pass" },
  { m: "(had|have|has) been (#Past|#Part)", t: "Pass", r: "been-pass" },
  { m: "will be being? (#Past|#Part)", t: "Pass", r: "will-be-pass" },
  {
    m: "#NN (am|is|are|was|were) #Adv? [(#Past|#Part)] by (the|a) #NN",
    g: 0,
    t: "Pass",
    r: "suffered-by"
  },
  { m: "(off && #Hyphenated) white", t: "Adj", r: "off-white" },
  {
    m: "[(is|are|am|was|were)] off white$",
    g: 0,
    u: "PhrV",
    t: "Cop",
    r: "off-white-cop"
  },
  { m: "(is|are|am|was|were) [off white]$", g: 0, t: "Adj", r: "off-white-pred" },
  { m: "[(all|both)] #Det #NN", g: 0, t: "NN", r: "all-noun" },
  { m: "#Sing is #Adv? [%Adj|Past%]$", g: 0, t: "Adj", r: "is-filled" },
  { m: "[#Past] #Sing is", g: 0, t: "Adj", r: "smoked-poutine" },
  { m: "[#Past] #Plur are", g: 0, t: "Adj", r: "baked-onions" },
  { m: "#Cop [fucked up?]", g: 0, t: "Adj", r: "swears-adj" },
  { m: "#Sing (seems|appears) #Adv? [#Past$]", g: 0, t: "Adj", r: "seems-filled" },
  { m: "#Cop #Adj? [(out|in|through)]$", g: 0, t: "Adj", r: "still-out" },
  {
    m: "^[(#Adj && !near && !inside && !outside && !opposite)] (the|your) #NN",
    g: 0,
    n: "(all|even)",
    t: "Inf",
    r: "shut-the"
  },
  {
    m: "(#Adj && #Hyphenated) [(#Hyphenated && #Past)]$",
    g: 0,
    t: "Adj",
    r: "red-shouldered"
  },
  {
    m: "[#Hyphenated (#Hyphenated && #Past)] (#NN|#Conj)",
    g: 0,
    t: "Adj",
    n: "#Adv",
    r: "faith-based"
  },
  {
    m: "[#Hyphenated (#Hyphenated && #Ger)] (#NN|#Conj)",
    g: 0,
    t: "Adj",
    n: "#Adv",
    r: "self-driving"
  },
  {
    m: "[#Past (#Hyphenated && #PhrV)] (#NN|#Conj)",
    g: 0,
    t: "Adj",
    r: "dammed-up"
  },
  { m: "(#Hyphenated && #Value) fold", t: "Adj", r: "two-fold" },
  { m: "must (#Hyphenated && #Inf)", t: "Adj", r: "must-win" },
  {
    m: `(#Hyphenated && #Inf) #Hyphenated`,
    t: "Adj",
    n: "#PhrV",
    r: "vacuum-sealed"
  },
  { m: "too much", t: "Adv Adj", r: "too-much" },
  { m: "a bit much", t: "Det Adv Adj", r: "a-bit-much" },
  { m: `[${adverbAdj}] #Adj`, g: 0, t: "Adv", r: "dark-green" },
  { m: `#Cop [far too] #Adj`, g: 0, t: "Adv", r: "far-too" },
  {
    m: `#V [${noLy}] !#NN?`,
    g: 0,
    n: "(#Cop|be|been|being|get|got|getting|become|became|becoming|feel|feels|feeling|#Det|#Prep)",
    t: "Adv",
    r: "shops-direct"
  },
  { m: "(be|been|being) (#Adv|not)+? [late]", g: 0, t: "Adj", r: "be-late" },
  { m: "(be|been|being) (#Adv|not)+? [early]", g: 0, t: "Adj", r: "be-early" },
  { m: `[#Plur] a lot !like?`, g: 0, t: "Pres", r: "studies-a-lot" },
  { m: "found it #Adv? [%Adj|Gerund%]", g: 0, t: "Adj", r: "found-it-ger" },
  { m: "found it #Adv? [isolating]$", g: 0, t: "Adj", r: "it-isolating" },
  { m: "a (little|bit|wee) bit? [#Ger]", g: 0, t: "Adj", r: "a-bit-ger" },
  {
    m: "#Ger [#Ger] #NN",
    g: 0,
    t: "Adj",
    n: "(impersonating|practicing|considering|assuming|enjoying|avoiding|stopping|starting|finishing)",
    r: "look-annoying"
  },
  {
    m: "(looked|look|looks) #Adv? [%Adj|Gerund%]",
    g: 0,
    t: "Adj",
    n: "(impersonating|practicing|considering|assuming)",
    r: "looked-amazing"
  },
  { m: "[%Adj|Gerund%] #Det", g: 0, t: "Ger", r: "developing-a" },
  { m: "%Noun|Gerund% %Adj|Gerund%", t: "Ger #Adj", r: "alluring" },
  { m: "(his|its) [%Adj|Noun%] !#NN?", g: 0, t: "NN", n: "#Hyphenated", r: "his-fine" },
  { m: "#Cop #Adv? [all]", g: 0, t: "NN", r: "is-all" },
  { m: `(have|had) [#Adj] #Prep .`, g: 0, t: "NN", r: "have-fun" },
  { m: `#Ger (giant|capital|center|zone|application)`, t: "NN", r: "brewing-giant" },
  { m: `#Prep (a|an) [#Adj]$`, g: 0, t: "NN", r: "an-instant" },
  { m: `[brand #Ger?] new`, g: 0, t: "Adv", r: "brand-new" },
  { m: `(#Det|#Comp|new|different) [kind] of`, g: 0, t: "NN", r: "some-kind" },
  { m: `#Poss [%Adj|Noun%] #NN`, g: 0, t: "Adj", r: "her-favourite" },
  { m: `(must && #Hyphenated) .`, t: "Adj", r: "must-hyphen" },
  {
    m: `#Det [#Adj]$`,
    g: 0,
    t: "NN",
    n: "(this|that|#Comp|#Sup)",
    r: "det-adj"
  },
  {
    m: `(#NN && #Hyphenated) (#Adj && #Hyphenated)`,
    t: "Adj",
    n: "(this|that|#Comp|#Sup)",
    r: "company-wide"
  },
  {
    m: `[%Adj|Noun%] #NN`,
    n: "(#Pron|#Prop)",
    g: 0,
    t: "Adj",
    r: "stable"
  },
  { m: "[way] #Adv #Adj", g: 0, t: "Adv", r: "way-too-adj" },
  { m: "#V  [like]", g: 0, n: "(#Mod|#PhrV)", t: "Adv", r: "verb-like" },
  { m: "(barely|hardly) even", t: "Adv", r: "barely-even" },
  { m: "even left", t: "#Adv #V", r: "even-left" },
  {
    m: "#Pres [(hard|quick|bright|slow|fast|backwards|forwards)]",
    n: "(#Cop|feel|feels|look|looks|seem|seems|appear|appears|sound|sounds|smell|smells|taste|tastes|become|becomes|grow|grows|get|gets|stay|stays|remain|remains)",
    g: 0,
    t: "Adv",
    r: "lazy-ly"
  },
  { m: "#Cop [#Adv]$", g: 0, t: "Adj", r: "is-well" },
  { m: "a [(little|bit|wee) bit?] #Adj", g: 0, t: "Adv", r: "a-bit-cold" },
  { m: "(become|fall|grow) #Adv? [#Past]", g: 0, t: "Adj", r: "weakened" },
  { m: "(a|an) #Adv [#Part] #NN", g: 0, t: "Adj", r: "beaten" },
  { m: "(do|does|did) #Adv? [(better|worse)]", g: 0, t: "Adv", r: "do-better" },
  {
    m: "#Ger #Adv? [close]",
    g: 0,
    t: "Adv",
    n: "(getting|becoming|feeling)",
    r: "being-close"
  },
  {
    m: "(#Pres|#Past) [back]",
    g: 0,
    t: "Adv",
    n: "(#PhrV|#Cop)",
    r: "charge-back"
  },
  { m: "#Det [well] !#Past?", g: 0, t: "NN", r: "well" },
  { m: "(#Pres && !#Cop) [well]", g: 0, t: "Adv", r: "sees-well" },
  { m: "[sun] the #Ord", g: 0, t: "WeekDay", r: "sun-the-5th" },
  { m: "#Date (on|this|next|last|during)? [sun]", g: 0, t: "WeekDay", r: "1pm-sun" },
  { m: `(in|by|before|during|on|until|after|of|within|all) [sat]`, g: 0, t: "WeekDay", r: "sat" },
  { m: `#Prep [(march|may)]`, g: 0, t: "Month", r: "in-month" },
  { m: "(this|next|last) march !#Inf?", t: "#Date #Month", r: "this-march" },
  { m: "(this|next|last) may !#Inf?", t: "#Date #Month", r: "this-may" },
  { m: `(march|may) the? #Value`, t: "#Month #Date #Date", r: "march-5th" },
  { m: `#Value of? (march|may)`, t: "#Date #Date #Month", r: "5th-of-march" },
  { m: `[(march|may)] .? #Date`, g: 0, t: "Month", r: "march-and-feb" },
  { m: `#Date .? [(march|may)]`, g: 0, t: "Month", r: "feb-and-march" },
  { m: `#Adv [(march|may)]`, g: 0, t: "V", n: "(early|late)", r: "quickly-march" },
  { m: `#Value (am|pm)`, t: "Time", r: "2-am" },
  { m: "#Value of #Month", t: "Date", r: "value-of-month" },
  { m: "#Month #Value to #Value", t: "Date", r: "value-to-value" },
  { m: "#Month the #Value", t: "Date", r: "month-value" },
  { m: "(#WeekDay|#Month) #Value", t: "Date", r: "date-value" },
  { m: "#Value (#WeekDay|#Month)", t: "Date", r: "value-date" },
  { m: `#Month #NumRange`, t: "Date", r: "aug-20-21" },
  { m: `#WeekDay #Month #Ord`, t: "Date", r: "weekday-date" },
  { m: `#Month #Ord #Card`, t: "Date", r: "month-day-year" },
  { m: `(#Place|#Dem) (standard|daylight|central|mountain)? time`, t: "Timezone", r: "standard-time" },
  {
    m: `(eastern|mountain|pacific|central|atlantic) (standard|daylight|summer)? time`,
    t: "Timezone",
    r: "eastern-time"
  },
  { m: `(central|western|eastern) european time`, t: "Timezone", r: "central-time" },
  { m: "[(right|rights)] of .", g: 0, t: "NN", r: "right-of" },
  { m: "(we|us) [all]", g: 0, t: "NN", r: "we-all" },
  { m: "due to [#V]", g: 0, t: "NN", r: "due-to" },
  { m: "#Poss #Ord [#Past]", g: 0, t: "NN", r: "first-thought" },
  {
    m: "(the|this|those|these) #Adj [%Noun|Verb%]",
    g: 0,
    t: "NN",
    n: "#Cop",
    r: "adj-verb"
  },
  { m: "(the|this|those|these) #Adv #Adj [#V]", g: 0, t: "NN", r: "det-adv-verb" },
  { m: "the [#V] #Prep .", g: 0, t: "NN", r: "det-verb-prep" },
  { m: "#Det #NN of [#V]", g: 0, t: "NN", n: "#Ger", r: "noun-of-noun" },
  {
    m: "#Past #Prep [#Pres]",
    g: 0,
    n: "#Ger",
    t: "NN",
    r: "ended-in-ruins"
  },
  { m: "(#Sing && @hasHyphen) #Pres", t: "NN", r: "hyphen-verb" },
  { m: "is no [#V]", g: 0, t: "NN", r: "is-no-verb" },
  { m: "#Det [(shit|damn|hell)]", g: 0, t: "NN", r: "swears-noun" },
  { m: "to [(shit|hell)]", g: 0, t: "NN", r: "to-swears" },
  {
    m: "(the|those|these|a|an) #Adj? [(#Pres && !#Ger && !#Cop && !seem && !appear && !include) #Prt?]",
    g: 0,
    t: "NN",
    n: "the (poor|rich|young|old|elderly|unemployed|homeless|disabled)",
    r: "det-inf"
  },
  { m: "#NN #Actor", t: "Actor", n: "(#Pers|#Pron)", r: "thing-doer" },
  { m: "#Ger #Actor", t: "Actor", r: "ger-doer" },
  { m: `co #Sing`, t: "Actor", r: "co-noun" },
  {
    m: `[#NN+] #Actor`,
    g: 0,
    t: "Actor",
    n: "(#Hon|#Pron|#Poss)",
    r: "air-traffic"
  },
  {
    m: `(urban|cardiac|cardiovascular|respiratory|medical|clinical|visual|graphic|creative|dental|exotic|fine|certified|registered|technical|virtual|professional|amateur|junior|senior|special|pharmaceutical|theoretical)+ #NN? #Actor`,
    t: "Actor",
    r: "fine-artist"
  },
  {
    m: `#NN+ (coach|chef|king|engineer|fellow|personality|boy|girl|man|woman|master)`,
    t: "Actor",
    r: "dance-coach"
  },
  { m: `chief . officer`, t: "Actor", r: "chief-officer" },
  { m: `chief of #NN+`, t: "Actor", r: "chief-police" },
  { m: `senior? vice? president of #NN+`, t: "Actor", r: "president-of" },
  { m: "#V (a|an) [#Value]$", g: 0, t: "Sing", r: "did-a-value" },
  { m: "the [(can|will|may)]", g: 0, t: "Sing", r: "can" },
  { m: "#First #Acronym? (#Poss && #Last)", t: "Poss", r: "name-poss" },
  { m: "#Org+ #Poss", t: "Poss", r: "org-poss" },
  { m: "#Place+ #Poss", t: "Poss", r: "place-poss" },
  { m: "#Poss #Pres #Prt?", n: "(#Ger|her)", t: "NN", r: "poss-verb" },
  { m: "(my|our|their|her|his|its) [(#Plur && #Actor)] #NN", g: 0, t: "Poss", r: "my-dads" },
  { m: "#Value of a [second]", g: 0, u: "Value", t: "Sing", r: "10th-second" },
  {
    m: `#Det #NN [${infNouns}] !(#Prep|to|#Adv)?`,
    g: 0,
    t: "NN",
    r: "noun-sense"
  },
  { m: "[#Pres] (of|by|for) (a|an|the) #NN #Cop", g: 0, t: "Plur", r: "photographs-of" },
  { m: "#Inf and [%Noun|Verb%]", g: 0, t: "Inf", r: "fight-and-win" },
  { m: "#NN and [#V] and #NN", g: 0, t: "NN", r: "and-flowers" },
  { m: "the #Card [%Adj|Noun%]", g: 0, t: "NN", r: "1992-classic" },
  { m: "#Cop the [%Adj|Noun%] #NN", g: 0, t: "Adj", r: "premier-uni" },
  { m: "#Past #Poss [#V]", g: 0, t: "NN", n: "(saw|made)", r: "left-her-boots" },
  { m: "#Value [%Plural|Verb%]", g: 0, t: "Plur", n: "(one|1|a|an)", r: "35-signs" },
  { m: "had [%Noun|Verb%]", g: 0, t: "NN", n: "(#Ger|come|become)", r: "had-time" },
  { m: "%Adj|Noun% %Noun|Verb%", t: "#Adj #NN", n: "#Prop #NN", r: "instant-access" },
  {
    m: "#Adj #NN [%Plural|Verb%]$",
    g: 0,
    t: "Plur",
    n: "#Pron",
    r: "near-death"
  },
  { m: "#Poss #NN [(colors|colours)]$", g: 0, t: "Plur", r: "guild-colors" },
  { m: "(this|that|the|a|an) [#Ger #Inf]", g: 0, t: "Sing", r: "planning" },
  { m: "(that|the) [#Ger #Pres]", g: 0, ifNo: "#Cop", t: "Plur", r: "paving-stones" },
  { m: "#Adj [#Ger]", g: 0, t: "NN", n: "(still|even|just)", r: "early-warning" },
  { m: "[#Ger] #Adv? not? #Cop", g: 0, t: "Activity", r: "ger-cop" },
  { m: "#Cop [(#Ger|#Activity)] #Cop", g: 0, t: "Ger", r: "are-doing-is" },
  { m: "#Sing for [%Noun|Gerund%]", g: 0, t: "Ger", r: "noun-for-ger" },
  { m: "#Comp (for|at) [%Noun|Gerund%]", g: 0, t: "Ger", r: "better-for-ger" },
  {
    m: "(#Past|#Pres) for [%Noun|Gerund%]",
    g: 0,
    t: "Ger",
    r: "for-shouting"
  },
  { m: "#Pres the [#Ger]", g: 0, t: "NN", r: "touching" },
  ...["click", "clicks", "selects", "pick", "picks"].map((word) => ({
    m: `(#Pron|#Sing|#Plur) [${word} (submit|save|cancel)]$`,
    g: 0,
    t: "Pres NN",
    r: "click-button"
  })),
  ...["runs", "walks", "barks", "swims", "sleeps"].map((word) => ({
    m: `^(#Det|#Poss) #Adj+? #Sing #Adv+? [${word}] #Adv+?$`,
    g: 0,
    t: "Pres",
    r: "sing-subj-verb"
  })),
  { m: "#Inf (this|that|the) [#Inf]", g: 0, t: "NN", r: "do-this-dance" },
  { m: "#Ger #Det [#Inf]", g: 0, t: "NN", r: "running-a-show" },
  {
    m: "#Det (only|further|just|more|backward) [#Inf]",
    g: 0,
    t: "NN",
    r: "only-reason"
  },
  { m: "(the|this|a|an) [#Inf] #Adv? #V", g: 0, t: "NN", r: "det-verb-subj" },
  {
    m: "#Det #Adj #Adj? [#Inf]",
    g: 0,
    t: "NN",
    n: "the (poor|rich|young|old|elderly|unemployed|homeless|disabled)",
    r: "a-nice-inf"
  },
  { m: "#Det #Dem [#Pres]", g: 0, t: "NN", r: "mexican-train" },
  { m: "#Adj #NN+ [#Inf] #Cop", g: 0, t: "NN", r: "career-move" },
  { m: "at some [#Inf]", g: 0, t: "NN", r: "at-some-inf" },
  { m: "(go|goes|went) [to (sleep|work)]", g: 0, t: "Prep NN", r: "goes-to-verb" },
  ...["a", "an"].map((word) => ({
    m: `${word} #Adj? #NN [#Inf] (#Prep|#NN)`,
    g: 0,
    n: "from",
    t: "NN",
    r: "a-noun-inf"
  })),
  { m: "(a|an) #NN [#Inf]$", g: 0, t: "NN", r: "noun-inf-end" },
  { m: "#Ger #Adj? for [#Inf]", g: 0, t: "NN", r: "running-for" },
  { m: "#Plur on [#Inf]", g: 0, t: "NN", r: "on-stage" },
  { m: "number of [#Pres]", g: 0, t: "NN", r: "number-of-x" },
  {
    m: "(try|use|attempt|build|make) [%Noun|Verb% #Prt?]",
    n: "(#Cop|#NN|sure|fun|up)",
    g: 0,
    t: "NN",
    r: "do-verb"
  },
  { m: "^[#Inf] (is|was)", g: 0, t: "NN", r: "checkmate-is" },
  { m: "[cause] #Pron #V", g: 0, t: "Conj", r: "cause-cuz" },
  { m: "this [#Plur]", g: 0, t: "Pres", n: "(#Prep|#Date)", r: "this-verbs" },
  {
    m: "#NN [that %Plural|Verb%]",
    g: 0,
    t: "Conj Pres",
    n: "(#Prep|#Pron|way)",
    r: "that-rocks"
  },
  ...["let", "make", "made"].map((word) => ({
    m: `${word} (him|her|it|#Pers|#Place|#Org)+ [#Sing] (a|an|the|it)`,
    g: 0,
    t: "Inf",
    r: "let-him-glue"
  })),
  {
    m: "#V (all|every|each|most|some|no) [#Pres]",
    n: "#Mod",
    g: 0,
    t: "NN",
    r: "quant-verb-noun"
  },
  {
    m: "(had|have|was|were) #Adj [#Pres]",
    g: 0,
    t: "NN",
    n: "better",
    r: "adj-verb-noun"
  },
  { m: "#Value #Adj [#Pres]", g: 0, t: "NN", n: "#Cop", r: "one-big-reason" },
  {
    m: "#Past #Adj+ [#Pres]",
    g: 0,
    t: "NN",
    n: "(#Cop|better)",
    r: "wide-support"
  },
  { m: "(many|few|several|couple) [#Pres]", g: 0, t: "NN", n: "#Cop", r: "many-poses" },
  {
    m: "#Det #Adv #Adj [%Noun|Verb%]",
    g: 0,
    t: "NN",
    n: "#Cop",
    r: "very-big-dream"
  },
  { m: "from #NN to [%Noun|Verb%]", g: 0, t: "NN", r: "start-finish" },
  {
    m: "(for|with|of) #NN (and|or|not) [%Noun|Verb%]",
    g: 0,
    t: "NN",
    n: "#Pron",
    r: "food-and-gas"
  },
  { m: "#Adj #Adj [#Pres]", g: 0, t: "NN", n: "#Cop", r: "little-store" },
  {
    m: "#Ger #Adv? #Comp [#Pres]",
    g: 0,
    t: "NN",
    n: "#Cop",
    r: "higher-costs"
  },
  { m: `to #Pres #NN [#Pres] #Prep`, g: 0, t: "NN", r: "gas-exchange" },
  { m: `#Ger like #Adj? [#Pres]`, g: 0, t: "Plur", r: "like-hot-cakes" },
  { m: `some #Adj [#Pres]`, g: 0, t: "NN", r: "some-reason" },
  { m: `for some [#Pres]`, g: 0, t: "NN", r: "for-some" },
  { m: `(same|some|the|that|a) kind of [#Pres]`, g: 0, t: "NN", r: "some-kind-of" },
  { m: `(same|some|the|that|a) type of [#Pres]`, g: 0, t: "NN", r: "some-type-of" },
  { m: `#Ger #Adj #Prep [#Pres]`, g: 0, t: "NN", r: "better-for" },
  { m: `(get|got|have) #Comp [#Pres]`, g: 0, t: "NN", r: "got-better-aim" },
  { m: `#PhrV #Prt #Prep [#Pres]`, g: 0, t: "NN", r: "given-up-on-x" },
  { m: "there (are|were) #Adj? [#Pres]", g: 0, t: "Plur", r: "there-are" },
  {
    m: "#Value [#Pres] of",
    g: 0,
    n: "(one|1|#Cop|#Inf)",
    t: "Plur",
    r: "2-trains"
  },
  { m: "[#Pres] (are|were) #Adj", g: 0, t: "Plur", r: "compromises" },
  { m: "^[(hope|guess|thought|think)] #Pron #V", g: 0, t: "Inf", r: "suppose-i" },
  { m: "#Poss #Adj [#V]", g: 0, t: "NN", n: "#Cop", r: "full-support" },
  { m: "[(tastes|smells)] #Adv? #Adj", g: 0, t: "Pres", r: "tastes-good" },
  {
    m: "#Cop (#Ger && !being) [(#Pres && !#Ger)] !by?",
    g: 0,
    t: "NN",
    n: "going",
    r: "ignoring"
  },
  { m: "#Det #Adj? [(shed|thought|rose|bid|saw|spelt)]", g: 0, t: "NN", r: "noun-past" },
  { m: "how to [%Noun|Verb%]", g: 0, t: "Inf", r: "how-to-noun" },
  {
    m: "(ready|available|difficult|hard|easy|made|attempt|try) to [%Noun|Verb%]",
    g: 0,
    t: "Inf",
    r: "ready-to-noun"
  },
  {
    m: "(bring|went|go|drive|run|bike) [to (market|work|court|school|bed|church|prison)]",
    g: 0,
    t: "Prep NN",
    r: "bring-to-noun"
  },
  { m: "#Mod #NN [%Noun|Verb%]", g: 0, t: "Inf", r: "would-you-look" },
  { m: "#Cop just [#Inf]", g: 0, t: "NN", r: "is-just-spam" },
  { m: "^%Noun|Verb% %Plural|Verb%", t: "Imp #Plur", r: "req-copies" },
  { m: "#Adj #Plur and [%Plural|Verb%]", g: 0, t: "#Plur", r: "and-drinks" },
  { m: "#Det #Year [#V]", g: 0, t: "NN", r: "1968-film" },
  { m: "#Det [#PhrV #Prt]", g: 0, t: "NN", r: "break-up" },
  {
    m: "#Det [%Adj|Noun%] #NN",
    g: 0,
    t: "Adj",
    n: "(#Pron|#Poss|#Prop)",
    r: "individual"
  },
  { m: "^[%Noun|Verb%] or #Inf", g: 0, t: "Inf", r: "work-or" },
  {
    m: "to #Inf [#Pres]",
    g: 0,
    t: "NN",
    n: "(#Ger|#Cop|help)",
    r: "to-give-thanks"
  },
  { m: "[(#NN && !#Pron)] me", g: 0, t: "V", r: "kills-me" },
  { m: "%Plural|Verb% %Plural|Verb%", t: "#Pres #Plur", r: "removes" },
  { m: "i [#NN] the #NN", g: 0, t: "Inf", r: "i-water" },
  {
    m: "(did|does|will) the #NN [%Noun|Verb%]",
    g: 0,
    t: "Inf",
    r: "q-noun-verb"
  },
  {
    m: "#Value #NN of [%Noun|Verb%]",
    g: 0,
    t: "NN",
    r: "qty-of-noun"
  },
  ...["stops", "looks", "rings"].map((word) => ({
    m: `(when|whenever|before|after|until|since|as|while|than) (#Det|#Poss) #Adj+? #NN [(%Plural|Verb% && ${word})]$`,
    g: 0,
    t: "Pres",
    r: `${word}-clause-verb`
  })),
  {
    m: "(sun|moon|river|water|tide|temperature|prices|he|she|we|they|i) [rose] #Adv+?$",
    g: 0,
    t: "Past",
    r: "sun-rose"
  },
  { m: "(#NN && !#Poss) [woke] #Adv+?$", g: 0, t: "Past", r: "cat-woke" },
  { m: "#Money and #Money #Currency?", t: "Money", r: "money-and" },
  { m: "#Value #Currency [and] #Value (cents|ore|centavos|sens)", g: 0, t: "Money", r: "and-5-cents" },
  { m: "#Value (mark|rand|won|rub|ore)", t: "#Money #Currency", r: "4-mark" },
  { m: "a pound", t: "#Money #Unit", r: "a-pound" },
  { m: "#Value (pound|pounds)", t: "#Money #Unit", r: "4-pounds" },
  { m: "[half] of? (a|an)", g: 0, t: "Frac", r: "half-a" },
  { m: "[quarter] of? (a|an)", g: 0, t: "Frac", r: "quarter-a" },
  { m: "#Card and a half", t: "Frac", r: "and-a-half" },
  { m: "#Value (halves|halfs|quarters)", t: "Frac", r: "two-halves" },
  { m: "[#Card+] (#Frac && /s$/)", g: 0, t: "Frac", r: "seven-fifths" },
  { m: "[#Card+ #Ord] of .", g: 0, t: "Frac", r: "ord-of" },
  { m: "[(#Num && #Ord)] of .", g: 0, t: "Frac", r: "num-ord-of" },
  { m: "[(a|one) #Card?+ #Ord] of", g: 0, t: "Frac", r: "a-ord" },
  {
    m: "[(a|one) #Card+? (#Ord && !first && !second)]$",
    g: 0,
    t: "Frac",
    r: "solo-fraction"
  },
  { m: "#Card+ out? of every? #Card", t: "Frac", r: "out-of" },
  {
    m: "!once? [(a|an)] hundred",
    g: 0,
    t: "Value",
    r: "a-hundred"
  },
  {
    m: "!once? [(a|an)] thousand",
    g: 0,
    t: "Value",
    r: "a-thousand"
  },
  {
    m: "!once? [(a|an)] million",
    g: 0,
    t: "Value",
    r: "a-million"
  },
  {
    m: "!once? [(a|an)] billion",
    g: 0,
    t: "Value",
    r: "a-billion"
  },
  {
    m: "!once? [(a|an)] trillion",
    g: 0,
    t: "Value",
    r: "a-trillion"
  },
  { m: "(1|+1) #Value #PhoneNumber", t: "PhoneNumber", r: "country-code" },
  { m: "#Num #PhoneNumber", t: "PhoneNumber", r: "area-code" },
  { m: "#Dem #Currency", t: "Currency", r: "demonym-curr" },
  { m: "[#Value+] #Currency", g: 0, t: "Money", r: "value-curr" },
  { m: "#Value+ [#Currency]", g: 0, t: "Unit", r: "curr-unit" },
  { m: "#Value [(foot|feet)]", g: 0, t: "Unit", r: "foot-unit" },
  { m: "#Unit an hour", t: "Unit", r: "unit-an-hour" },
  { m: "(minus|negative) #Value", t: "Value", r: "minus-value" },
  { m: "#Value (point|decimal) #Value", t: "Value", r: "decimal-point" },
  { m: `#Multiple+ and #Value`, t: "Value", r: "mag-and-value" },
  { m: "#Value #Unit [(per|an) (hr|hour|sec|second|min|minute)]", g: 0, t: "Unit", r: "unit-per-dur" },
  { m: "#Card percent", t: "#Percent #Unit", r: "value-percent" },
  {
    m: "#Cop [(#NN|#Pres)] #Last",
    g: 0,
    t: "First",
    n: "#Ger",
    r: "cop-noun-last"
  },
  {
    m: "(sister|pope|brother|father|aunt|uncle|grandpa|grandfather|grandma) #Prop",
    t: "Pers",
    r: "lady-title",
    safe: true
  },
  { m: "#First [#Det #NN] #Last", g: 0, t: "Pers", r: "first-noun-last" },
  {
    m: "#Prop (b|c|d|e|f|g|h|j|k|l|m|n|o|p|q|r|s|t|u|v|w|x|y|z) #Prop",
    t: "Pers",
    r: "name-init-name",
    safe: true
  },
  { m: "#Acronym #Last", t: "Pers", r: "acro-last", safe: true },
  { m: "#Pers (jr|sr|md)", t: "Pers", r: "person-hon" },
  { m: "#Hon #Acronym", t: "Pers", r: "hon-init" },
  { m: "#Pers #Pers the? #RomanNumeral", t: "Pers", r: "roman-numeral" },
  { m: "#First [/^[bdefghjlmnopqstvwxyz]$/]", g: 0, t: ["Acronym", "Pers"], r: "john-e" },
  { m: "#NN van der? #NN", t: "Pers", r: "van-der-noun", safe: true },
  { m: "(king|queen|prince|saint|lady) of #NN", t: "Pers", r: "king-of-noun", safe: true },
  { m: "(prince|lady) #Place", t: "Pers", r: "lady-place" },
  { m: "(king|queen|prince|saint) #Prop", t: "Pers", n: "#Place", r: "saint-foo" },
  { m: "al (#Pers|#Prop)", t: "Pers", r: "al-borlen", safe: true },
  { m: "#First de #NN", t: "Pers", r: "bill-de-noun" },
  { m: "#First (bin|al) #NN", t: "Pers", r: "bill-al-noun" },
  { m: "#First #Acronym #Prop", t: "Pers", r: "bill-acro-title" },
  { m: "#Hon #First? #Prop", t: "Pers", r: "dr-john-title" },
  { m: "#First the #Adj", t: "Pers", r: "name-the-great" },
  { m: "#Prop (van|al|bin) #Prop", t: "Pers", r: "title-van-title", safe: true },
  { m: "#Prop (de|du) la? #Prop", t: "Pers", n: "#Place", r: "title-de-title" },
  { m: "#Sing #Acronym #Last", t: "#First #Pers .", r: "title-acro-noun", safe: true },
  { m: "[#Prop] #Pers", g: 0, t: "Pers", r: "proper-person", safe: true },
  {
    m: "#Pers [#Prop #Prop]",
    g: 0,
    t: "Pers",
    n: "#Poss",
    r: "three-names",
    safe: true
  },
  {
    m: "#First #Acronym? [#Prop]",
    g: 0,
    t: "Last",
    n: "#Poss",
    r: "first-title"
  },
  { m: "#First #Acronym #NN", t: "Pers", r: "n-acro-noun", safe: true },
  { m: "#First [(de|di|du|van|von)] #Pers", g: 0, t: "Last", r: "de-first" },
  {
    m: "[(lieutenant|corporal|sergeant|captain|qeen|king|admiral|major|colonel|marshal|president|queen|king)+] #Prop",
    g: 0,
    t: "Hon",
    r: "sergeant-john"
  },
  {
    m: "[(private|general|major|rear|prime|field|count)] #Hon? #Pers",
    g: 0,
    t: ["Hon", "Pers"],
    r: "ambg-hon"
  },
  { m: "[(miss && @isTitleCase)] #Pers", g: 0, t: ["Hon", "Pers"], r: "miss-hon" },
  {
    m: "#Hon #First [#Sing]",
    g: 0,
    t: "Last",
    n: "#Poss",
    r: "dr-john-foo",
    safe: true
  },
  {
    m: "[(his|her) (majesty|honour|worship|excellency|honorable)] #Pers",
    g: 0,
    t: "Hon",
    r: "his-excellency"
  },
  { m: "#Hon #Actor", t: "Hon", r: "lt-colonel" },
  { m: "[first lady] #Pers", g: 0, t: "Hon", r: "first-lady" },
  { m: "(first|second|third|1st|2nd|3rd) lieutenant", t: "Hon", r: "ord-lt" },
  { m: "#Pers #RomanNumeral", t: "Pers", r: "louis-iv" },
  {
    m: "#First #NN$",
    t: ". #Last",
    n: "(#Poss|#Org|#Place|#Pron|@hasTitleCase)",
    r: "first-noun"
  },
  { m: "%Person|Date% #Acronym? #Prop", t: "Pers", r: "jan-thierson" },
  { m: "%Person|Noun% #Acronym? #Prop", t: "Pers", r: "switch-person", safe: true },
  { m: "%Person|Noun% #Org", t: "Org", r: "olive-garden" },
  { m: "(%Person|Verb% && #Pers) #Acronym? #Prop", t: "Pers", r: "verb-proper", ifNo: "#Actor" },
  { m: `#Adv [(%Person|Verb% && !@isTitleCase)]`, g: 0, t: "V", r: "really-mark" },
  { m: `[%Person|Verb%] (#Adv|#Comp)`, g: 0, t: "V", r: "drew-closer" },
  { m: `(%Person|Verb% && #Pers) #Pers`, t: "Pers", r: "rob-smith" },
  { m: `%Person|Verb% #Acronym #Prop`, t: "Pers", r: "rob-a-smith" },
  { m: "(will && @isTitleCase) #Prop", t: "Pers", r: "will-name" },
  {
    m: "(#First && !#Poss) [#Sing] #V",
    g: 0,
    safe: true,
    t: "Last",
    r: "jack-layton"
  },
  { m: "^[#Sing] #Pers #V", g: 0, safe: true, t: "Pers", r: "sherwood" },
  {
    m: "#Cop [(pretty|dead|full|well|sure)] #Adj",
    g: 0,
    t: "Adv",
    r: "sometimes-adv"
  },
  { m: "(#Pron|#Pers) (had|#Adv)? [better] #Pres", g: 0, t: "Mod", r: "i-better" },
  { m: "(#Mod|i|they|we|do) not? [like]", g: 0, t: "Pres", r: "modal-like" },
  { m: "(#NN && !#Poss) #Adv? [left]", g: 0, t: "Past", r: "left-verb" },
  { m: "#NN #Adv? [(bit && #Inf)]", g: 0, t: "Past", r: "bit-past" },
  { m: "will #Adv? not? #Adv? [be] #Ger", g: 0, t: "Cop", r: "will-be-cop" },
  { m: "will #Adv? not? #Adv? [be] #Adj", g: 0, t: "Cop", r: "be-cop" },
  { m: "[march] (up|down|back|toward)", n: "#Date", g: 0, t: "Inf", r: "march-to" },
  { m: "(#Pron|#Plur|#Mod) #Adv+? [home] to", g: 0, t: "Inf", r: "birds-home-to" },
  { m: "(#Cop|be|been|being) #Adv+? [home] to", g: 0, t: "NN", r: "is-home-to" },
  {
    m: "(#Cop|be|been|being|remain|remains|remained) #Adv+? [subject] to",
    g: 0,
    t: "Adj",
    r: "is-subj-to"
  },
  {
    m: "(#Cop|be|been|being|remain|remains|remained) #Adv+? subject [to]",
    g: 0,
    u: "Conj",
    t: "Prep",
    r: "pred-to"
  },
  {
    m: "(#Cop|be|been|being|remain|remains|remained) #Adv+? subject to [%Noun|Verb%]",
    g: 0,
    t: "NN",
    r: "pred-to-noun"
  },
  {
    m: "(#Cop|be|been|being) #Adv+? home [to] #Adj+? #NN",
    g: 0,
    u: "Conj",
    t: "Prep",
    r: "home-to-noun"
  },
  { m: `(were|was) being [#Pres]`, g: 0, t: "Past", r: "was-being" },
  {
    m: `(had|has|have) [been (#Past && /en$/)]`,
    g: 0,
    t: "Aux Part",
    r: "been-broken"
  },
  { m: `(had|has|have) [been (#Past && /ed$/)]`, g: 0, t: "Aux Past", r: "been-smoked" },
  { m: `(had|has) #Adv? [been] #Adv? #Past`, g: 0, t: "Aux", r: "had-been-adj" },
  ...["had", "has"].map((word) => ({
    m: `${word} to [#NN] (#Det|#Poss)`,
    g: 0,
    t: "Inf",
    r: "had-to-noun"
  })),
  {
    m: `(do|does|did|#Mod) (this|that|these|those) [work]`,
    g: 0,
    t: "Inf",
    r: "does-that-work"
  },
  { m: `(has|have|had) read`, t: "Aux Part", r: "read-read" },
  { m: "#Plur that %Noun|Verb%", t: ". #Prep #Inf", r: "jobs-that-work" },
  { m: "[works] for me", g: 0, t: "Pres", r: "works-for-me" },
  { m: "as #Pron [please]", g: 0, t: "Inf", r: "as-we-please" },
  {
    m: "[(co|mis|de|inter|intra|pre|re|un|counter)] #V",
    g: 0,
    t: ["V", "Prefix"],
    n: "(#Cop|#PhrV)",
    r: "co-write"
  },
  { m: "[(out|under|over)] #Inf", g: 0, t: ["V", "Prefix"], r: "dir-verb-pre" },
  { m: "#Past and [%Adj|Past%]", g: 0, t: "Past", r: "past-and-ambig" },
  { m: "[(%Adj|Past% && !#Adj)] and #Past", g: 0, t: "Past", r: "ambig-and-past" },
  { m: "#Cop #Pron [%Adj|Past%]", g: 0, t: "Adj", r: "is-he-stoked" },
  { m: "to [%Noun|Verb%] #Prep", g: 0, t: "Inf", r: "to-dream-of" },
  {
    m: "^[developed] (#Adj|#Prop)+? (backend|frontend|software|architecture|applications|apps|systems)",
    g: 0,
    t: "Past",
    n: "(#Pres|#Cop|#Mod)",
    r: "developed"
  },
  { m: "does (#Adv|not)? [%Adj|Present%]", g: 0, t: "Inf", r: "does-mean" },
  { m: "[(fine|okay|cool|ok)] by me", g: 0, t: "Adj", r: "okay-by-me" },
  { m: "i (#Adv|do)? not? [mean]", g: 0, t: "Pres", r: "i-mean" },
  { m: "will #Adj", t: "Aux Inf", r: "will-adj" },
  { m: "#Pron [#Adj] #Det #Adj? #NN", g: 0, t: "V", r: "he-adj-the" },
  {
    m: "#Adj and [(%Adj|Gerund% && #Ger)] !#Prep?",
    g: 0,
    t: "Adj",
    r: "rude-and-x"
  },
  { m: "got #Adv? [%Adj|Past%] of", g: 0, t: "Adj", r: "got-tired-of" },
  {
    m: "(seem|seems|seemed|appear|appeared|appears|feel|feels|felt|sound|sounds|sounded) (#Adv|#Adj)? [#Past]",
    g: 0,
    t: "Adj",
    r: "felt-loved"
  },
  { m: "a (bit|little|tad) [#Past #Prt?]", g: 0, t: "Adj", r: "a-bit-confused" },
  { m: "not be [%Adj|Past% #Prt?]", g: 0, t: "Adj", r: "not-be-adj" },
  { m: "#Cop just [%Adj|Past% #Prt?]", g: 0, t: "Adj", r: "is-just-right" },
  { m: "[%Adj|Past%] and #Adj", g: 0, t: "Adj", r: "failed-and" },
  {
    m: "(#Det|#Prep) #Adj? #NN or [#Past] #NN",
    g: 0,
    t: "Adj",
    n: "(#Cop|#Pron)",
    r: "or-heightened"
  },
  {
    m: "#Cop #Adv? #Adj and [(overworked|overwhelmed|overpaid|underpaid|overqualified|underqualified|understaffed)]$",
    g: 0,
    t: "Adj",
    r: "coord-state"
  },
  { m: "#Poss [#Past] #NN", g: 0, n: "#Cop", t: "Adj", r: "declared" },
  { m: "#Cop #Pron [%Adj|Present%]", g: 0, t: "Adj", r: "is-he-cool" },
  {
    m: "#Cop [%Adj|Past%] with",
    g: 0,
    t: "Adj",
    n: "(associated|worn|baked|aged|armed|bound|fried|loaded|mixed|packed|pumped|filled|sealed)",
    r: "crowded-with"
  },
  { m: "#Cop #Adv? [%Adj|Present%]$", g: 0, t: "Adj", r: "cop-adj" },
  { m: "being #Adv? [%Adj|Present%]", g: 0, t: "Adj", r: "being-adj" },
  {
    m: "(does|will) #Det #NN [%Adj|Present%]$",
    g: 0,
    t: "Inf",
    r: "q-adj-verb"
  },
  {
    m: "ought (#Adv|not)+? [to] (#Adv|not)+? #V",
    g: 0,
    t: "Aux",
    r: "ought-to"
  },
  {
    m: "ought (#Adv|not)+? to (#Adv|not)+? [be] (#Adv|not)+? #V",
    g: 0,
    t: "Aux",
    r: "ought-to-be"
  },
  { m: `will (#Adv|not)+? [have] (#Adv|not)+? #V`, g: 0, t: "Aux", r: "will-have-vb" },
  { m: `[#Cop] (#Adv|not)+? (#Ger|#Past)`, g: 0, t: "Aux", r: "cop-walking" },
  { m: `[(#Mod|did)+] (#Adv|not)+? #V`, g: 0, t: "Aux", r: "modal-verb" },
  {
    m: `#Mod (#Adv|not)+? [have] (#Adv|not)+? [had] (#Adv|not)+? #V`,
    g: 0,
    t: "Aux",
    r: "would-have"
  },
  { m: `[(has|had)] (#Adv|not)+? #Past`, g: 0, t: "Aux", r: "had-walked" },
  {
    m: "[(do|does|did|will|have|had|has|got)] (not|#Adv)+? #V",
    g: 0,
    t: "Aux",
    r: "have-had"
  },
  { m: "[about to] #Adv? #V", g: 0, t: ["Aux", "V"], r: "about-to" },
  { m: `#Mod (#Adv|not)+? [be] (#Adv|not)+? #V`, g: 0, t: "Aux", r: "would-be" },
  { m: "[(be|being|been)] #Part", g: 0, t: "Aux", r: "being-driven" },
  { m: "[may] #Adv? #Inf", g: 0, t: "Aux", r: "may-want" },
  {
    m: "#Cop (#Adv|not)+? [(be|being|been)] #Adv+? #Past",
    g: 0,
    t: "Aux",
    r: "being-walked"
  },
  { m: "[(be|been)] (#Adv|not)+? #Ger", g: 0, t: "Aux", r: "been-walking" },
  { m: "[used to] #Pres", g: 0, t: "Aux", r: "used-to-walk" },
  {
    m: "#Cop (#Adv|not)+? [going to] #Adv+? #Pres",
    g: 0,
    t: "Aux",
    r: "going-to-walk"
  },
  {
    m: "going to (#Adv|not)+? [be] (#Adv|not)+? #Past",
    g: 0,
    t: "Aux",
    r: "to-be-watched"
  },
  { m: "(is|was) #Adv? [no]", g: 0, t: "Neg", r: "is-no" },
  {
    m: "[(been|had|became|came)] #Past",
    g: 0,
    n: "#PhrV",
    t: "Aux",
    r: "been-told"
  },
  { m: "[(being|having|getting)] #V", g: 0, t: "Aux", r: "being-born" },
  { m: "[better] #Pres", g: 0, t: "Mod", n: "(#Cop|#Ger)", r: "better-go" },
  { m: "even better", t: "Adv #Comp", r: "even-better" },
  { m: "(#V && @hasHyphen) up", t: "PhrV", r: "foo-up" },
  { m: "(#V && @hasHyphen) off", t: "PhrV", r: "foo-off" },
  { m: "(#V && @hasHyphen) over", t: "PhrV", r: "foo-over" },
  { m: "(#V && @hasHyphen) out", t: "PhrV", r: "foo-out" },
  {
    m: "[#V (in|out|up|down|off|back)] (on|in)",
    g: 0,
    n: "#Cop",
    t: "PhrV Prt",
    r: "walk-in-on"
  },
  { m: "(lived|went|crept|go) [on] for", g: 0, t: "PhrV", r: "went-on" },
  { m: "#V (up|down|in|on|for)$", t: "PhrV #Prt", n: "#PhrV", r: "come-down" },
  {
    m: "#PhrV (in && #Prt) #Det",
    t: "#V #Prep #Det",
    u: "PhrV",
    r: "work-in-the"
  },
  ...["up", "down"].map((word) => ({
    m: `#V (him|her|it|us|himself|herself|itself|everything|something) [${word}]`,
    g: 0,
    t: "Adv",
    r: "phr-pron-adv"
  })),
  {
    m: "#PhrV [around] the #NN",
    g: 0,
    t: "Prep",
    r: "around-noun"
  },
  { m: "^do not? [#Inf #Prt?]", n: notIf2, g: 0, t: "Imp", r: "do-eat" },
  { m: "^please do? not? [#Inf #Prt?]", g: 0, t: "Imp", r: "please-go" },
  { m: "^just do? not? [#Inf #Prt?]", g: 0, t: "Imp", r: "just-go" },
  {
    m: "^[#Inf] (#Adj|#Adv|hard|high|fast|slow)$",
    g: 0,
    t: "Imp",
    n: "(so|such|rather|enough)",
    r: "go-quickly"
  },
  { m: "^[#Inf] (up|down|over) #Det", g: 0, t: "Imp", r: "turn-down" },
  {
    m: "^[#Inf] (your|my|the|a|an|any|each|every|some|more|with|on)",
    g: 0,
    n: "like",
    t: "Imp",
    r: "eat-my-shorts"
  },
  { m: "^[#Inf] (him|her|it|us|me|there)", g: 0, t: "Imp", r: "tell-him" },
  { m: "^[#Inf] #Adj #NN$", g: 0, t: "Imp", r: "loud-noises" },
  { m: "^[#Inf] (#Adj|#Adv)? and #Inf", g: 0, t: "Imp", r: "and-reserve" },
  { m: "^[go] please?$", g: 0, t: "Imp", r: "go-imp" },
  { m: "^[stop] please?$", g: 0, t: "Imp", r: "stop-imp" },
  { m: "^[wait] please?$", g: 0, t: "Imp", r: "wait-imp" },
  { m: "^[hurry] please?$", g: 0, t: "Imp", r: "hurry-imp" },
  { m: "^let (us|me) [#Inf]", g: 0, t: "Imp", r: "lets-leave" },
  {
    m: "^[(shut|close|open|start|stop|end|keep)] #Det #NN",
    g: 0,
    t: "Imp",
    r: "shut-the-door"
  },
  { m: "^[#PhrV #Prt] #Det #NN", g: 0, t: "Imp", r: "turn-off" },
  {
    m: "^(can|could|will|would) you (#Adv|not)+? please (#Adv|not)+? [#Inf]",
    g: 0,
    t: "Imp",
    r: "would-please"
  },
  {
    m: "^please (can|could|will|would) you (#Adv|not)+? [#Inf]",
    g: 0,
    t: "Imp",
    r: "please-you"
  },
  {
    m: "^(can|could|will|would) you (#Adv|not)+? [#Inf] .+? please$",
    g: 0,
    t: "Imp",
    r: "please-end"
  },
  { m: "^come #Inf", t: "Imp", n: "on", r: "come-have" },
  { m: "^come and #Inf", t: "Imp . Imp", r: "come-and-have" },
  {
    m: "^(and|but)? (then|please)? [#Inf] (yourself|yourselves)",
    g: 0,
    t: "Imp",
    r: "allow-yourself"
  },
  { m: "^[#Inf] what .", g: 0, t: "Imp", r: "look-what" },
  { m: "^[#Inf] (to|for|into|toward|here|there)", g: 0, t: "Imp", r: "go-to" },
  { m: "^[#Inf] (and|or) #Inf", g: 0, t: "Imp", r: "inf-and-inf" },
  { m: "^[#Inf] #Adj? #Sing #Sing", g: 0, t: "Imp", r: "eye-contact" },
  { m: "^do not (forget|omit|neglect) to [#Inf]", g: 0, t: "Imp", r: "do-not-forget" },
  { m: "^[#Inf] #Value #NN", g: 0, t: "Imp", r: "add-2-eggs" },
  { m: "#Cop #Adv+? [closing] (#Adv|soon)+?$", g: 0, t: "Ger", r: "closing" },
  { m: "(that|which) were [%Adj|Gerund%]", g: 0, t: "Ger", r: "were-growing" },
  { m: "u r", t: "#Pron #Cop", r: "u-r" },
  { m: "#NN [(who|whom)]", g: 0, t: "Det", r: "captain-who" },
  {
    m: "^#QW #Adv+? #Cop #Adv+? [(this|that|these|those)] #Adv+?$",
    g: 0,
    t: "Pron",
    r: "who-is-that"
  },
  {
    m: "#V [(this|that|these|those)] #Adv+? (yesterday|today|tonight|tomorrow)?$",
    g: 0,
    t: "Pron",
    r: "dem-obj"
  },
  { m: "some sort of", t: "Det NN Prep", r: "some-sort-of" },
  { m: "of some sort", t: "Prep Det NN", r: "of-some-sort" },
  { m: "^[some] #Inf #NN", g: 0, t: "Pron", r: "some-subj" },
  {
    m: "(put|puts|putting|place|placed|leave|left) #Pron [there]",
    g: 0,
    t: "Adv",
    r: "loc-there"
  },
  { m: "[such] (a|an|is)? #NN", g: 0, t: "Det", r: "such-skill" },
  { m: "(are|#Mod|see|do|for) [ya]", g: 0, t: "Pron", r: "are-ya" },
  { m: "[long live] .", g: 0, t: "#Adv #Inf", r: "long-live" },
  { m: "[there] (#Adv|#Pron)? #Cop", g: 0, t: "There", r: "there-is" },
  { m: "#Cop [there] .", g: 0, t: "There", r: "is-there" },
  { m: "#Mod #Adv? [there]", g: 0, t: "There", r: "should-there" },
  { m: "^[do] (you|we|they)", g: 0, t: "QW", r: "do-you" },
  { m: "^[does] (he|she|it|#Prop)", g: 0, t: "QW", r: "does-he" },
  { m: "#Det #NN+ [who] #V", g: 0, t: "Prep", r: "x-who" },
  { m: "#Det #NN+ [which] #V", g: 0, t: "Prep", r: "x-which" },
  { m: "guess who", t: "#Inf #QW", r: "guess-who" },
  { m: "[fucking] !#V", g: 0, t: "#Ger", r: "f-as-ger" },
  { m: "university of #Place", t: "Org", r: "uni-place" },
  { m: "#Prop & #Prop", t: "Prop", r: "name-and-name" },
  { m: `#Pers & #Pers ${companySuffix}`, t: "Org", r: "person-and" },
  { m: "#Last & #Last", t: "Org", r: "last-and-last" },
  { m: "#Org #Country", t: "Org", r: "org-country" },
  { m: "#Prop #Org", t: "Org", n: "#First", r: "title-org" },
  { m: "#Prop (ltd|co|inc|dept|assn|bros)", t: "Org", r: "org-abbrv" },
  { m: `the [#Acronym ${companySuffix}]`, g: 0, t: "Org", r: "acro", safe: true },
  { m: "[government of the? #Place+]", g: 0, t: "Org", r: "gov-of-x" },
  { m: "(health|school|commerce) board", t: "Org", r: "school-board" },
  {
    m: "(nominating|special|conference|executive|steering|central|congressional) committee",
    t: "Org",
    r: "special"
  },
  {
    m: "(world|global|international|national|#Dem) #Org",
    t: "Org",
    r: "global-org"
  },
  { m: "#NN+ (public|private) school", t: "School", r: "public-school" },
  { m: "#Place+ #SportsTeam", t: "SportsTeam", r: "place-team" },
  {
    m: "(dc|atlanta|minnesota|manchester|newcastle|sheffield) united",
    t: "SportsTeam",
    r: "united-team"
  },
  { m: "#Place+ fc", t: "SportsTeam", r: "fc-team" },
  {
    m: "#Place+ #NN{0,2} (club|society|group|team|committee|commission|association|guild|crew)",
    t: "Org",
    r: "place-society"
  },
  { m: "(west|north|south|east|western|northern|southern|eastern)+ #Place", t: "Region", r: "west-norfolk" },
  {
    m: "#City [(al|ak|az|ar|ca|ct|dc|fl|ga|id|il|nv|nh|nj|ny|oh|pa|sc|tn|tx|ut|vt|pr)]",
    g: 0,
    t: "Region",
    r: "us-state"
  },
  { m: "portland [(or && @isUpperCase)]", g: 0, t: "Region", r: "portland-or" },
  { m: "with [(turkey && !@isTitleCase)]", g: 0, u: "Place", t: "Uncountable", r: "with-turkey" },
  {
    m: "#Prop+ (cliff|place|range|pit|place|point|room|grounds|ruins)",
    t: "Place",
    r: "foo-point"
  },
  {
    m: "#Value #NN+ (st|street|rd|road|crescent|cr|way|tr|terrace|avenue|ave|lane|boulevard|blvd|drive|dr|parkway|way)",
    t: "Address",
    r: "address-st"
  },
  { m: "(port|mount|mt) #Prop", t: "Place", r: "port-name" },
  ...["who", "what", "where", "why", "how", "when"].map((word) => ({
    m: `[${word}] #NN #Cop #Adv? (#V|#Adj)`,
    g: 0,
    t: "Conj",
    r: "how-he-is-x"
  })),
  { m: "#Cop [(who|what|where|why|how|when)] #NN", g: 0, t: "Conj", r: "when-he" },
  { m: "#NN [that] #V #Adj", g: 0, t: "Conj", r: "that-seem" },
  { m: "#NN #Cop not? [that] #Adj", g: 0, t: "Adv", r: "that-adj" },
  {
    m: "[to] (#Det|#Poss|#Pron|#Email|#Url)",
    g: 0,
    u: "Conj",
    t: "Prep",
    r: "to-the-store"
  },
  { m: "[to] (#NN && !#V)", g: 0, u: "Conj", t: "Prep", r: "to-noun" },
  ...["above", "below", "under", "over"].flatMap((prep) => ["well", "just", "right", "directly"].map((word) => ({
    m: `${word} [${prep}] (#Det|#Poss|#Pron|#Prop)`,
    g: 0,
    t: "Prep",
    r: `well-${prep}`
  }))),
  { m: "#V #Adv? #NN [(that|which)]", g: 0, t: "Prep", r: "that-prep" },
  { m: "@hasComma [which] (#Pron|#V)", g: 0, t: "Prep", r: "which-cop" },
  { m: "(me|him|her|us|them|it) [like] #NN", g: 0, t: "Prep", r: "noun-like" },
  { m: "a #NN [like] (#NN|#Det)", g: 0, t: "Prep", r: "a-noun-like" },
  { m: "(#Adv && !lot) [like]", g: 0, t: "V", r: "really-like" },
  { m: "(#Cop|be|been|being) (not|never) [like]", g: 0, t: "Prep", r: "neg-like" },
  { m: "a lot [like] #NN", g: 0, t: "Prep", r: "lot-like" },
  { m: "#Inf #Pron [like]", g: 0, t: "Prep", r: "treat-like" },
  {
    m: "[before] (#Det|#Poss|#NN|#Ger|#Date)",
    g: 0,
    t: "Prep",
    r: "before-nominal"
  },
  { m: "[#QW] (#Pron|#Det)", g: 0, t: "Prep", r: "how-he" },
  { m: "[#QW] #Part", g: 0, t: "Prep", r: "when-stolen" },
  { m: "[how] (#Det|#Cop|#Mod|#Past)", g: 0, t: "QW", r: "how-is" },
  { m: "#Plur [(who|which|when)] .", g: 0, t: "Prep", r: "people-who" },
  { m: "holy (shit|fuck|hell)", t: "Expr", r: "swears-expr" },
  { m: "^come on", t: "Expr", r: "come-on" },
  {
    m: "(#NN && @hasComma) [like] #NN",
    g: 0,
    t: "Prep",
    r: "comma-like-ex"
  },
  ...["everyone", "everybody", "everything", "anyone", "anybody", "anything", "nobody", "nothing", "all"].map((word) => ({
    m: `${word} [but] (me|him|her|us|them|#Det|#Poss|#Prop)`,
    g: 0,
    t: "Prep",
    r: "exceptive-but"
  })),
  { m: "#V [under] (#Det|#Poss|#Pron)", g: 0, t: "Prep", r: "under-obj" },
  { m: "#NN [like] #NN+ (do|does|did)$", g: 0, t: "Prep", r: "noun-like-cmp" },
  ...["", "#Place ", "#Place #Place "].map((prefix5) => ({
    m: `#Plur [like] ${prefix5}(#Place && @hasComma) #Place`,
    g: 0,
    t: "Prep",
    r: "like-place"
  })),
  {
    m: "^[like] (#Det|#Poss)? #Adj+? (#NN && @hasComma)",
    g: 0,
    t: "Prep",
    r: "init-like"
  },
  { m: `@hasComma [like] ${subject} ${predicate}`, g: 0, t: "Conj", r: "comma-like-cl" },
  { m: `#NN [that] ${subject} ${predicate}`, g: 0, t: "Conj", r: "noun-that" },
  {
    m: "#V (#Det|#Poss)? #NN+? [(before|since)]$",
    g: 0,
    t: "Adv",
    n: "@hasQuestionMark",
    r: "time-adv"
  },
  { m: "(shortly|soon|long) [after]$", g: 0, t: "Adv", r: "after-adv" },
  { m: "(has|have|had) [since] #Past", g: 0, t: "Adv", r: "perf-since-adv" },
  { m: "#Past [yet]$", g: 0, t: "Adv", r: "yet-adv" },
  {
    m: "^(who|whom) #V #Pron #V [before]$",
    g: 0,
    t: "Prep",
    r: "before-end"
  },
  {
    m: "#Mod #Inf [when] #Det",
    g: 0,
    t: "Conj",
    r: "leave-when"
  },
  { m: "[(have|has|had)] running water", g: 0, u: "Aux", r: "have-water" },
  { m: "[#Cop] (enduring && #Adj) #NN", g: 0, u: "Aux", r: "enduring-cop" },
  ...[
    { match: "[(#Cop|been)] #Adv+? [tired]$", position: "end" },
    { match: "[(#Cop|been)] #Adv+? [(tired && @hasComma)]", position: "comma" }
  ].flatMap(({ match: match2, position }) => [
    { m: match2, g: 0, t: "Cop", u: "Pass", r: `tired-${position}-cop` },
    { m: match2, g: 0, u: "Aux", r: `tired-${position}-unaux` },
    { m: match2, g: 1, t: "Adj", r: `tired-${position}-adj` }
  ]),
  { m: "(has|have|had) (#Adv|not)+? been #Adv+? tired$", u: "Pass", r: "tired-unpass" },
  { m: "#Address in #Place", t: "Place", r: "address-place" },
  {
    m: "#Det (very|remarkably|extremely|quite|unusually) [%Adj|Noun%] #Actor",
    g: 0,
    t: "Adj",
    r: "degree-actor"
  },
  {
    m: "#Det [sleeping] (#Actor|#Pers|puppy|kitten|dog|cat|baby|babies|child|children)",
    g: 0,
    t: "Adj",
    r: "sleeping-mod"
  },
  {
    m: "^[%Noun|Verb%] #Past (#Det|#Poss) #Adj+? #NN",
    g: 0,
    t: "NN",
    r: "bare-subj-past"
  },
  { m: "#Det [present] #Adv+$", g: 0, t: "NN", r: "present-obj" },
  { m: "[(fall|falls|fell) in] #Month", g: 0, t: "#V #Prep", r: "fall-in-month" },
  {
    m: "^[had] #NN+ (#Adv|not)+? #Past",
    g: 0,
    t: "Condition",
    r: "had-cond",
    n: "@hasQuestionMark"
  },
  {
    m: "^[were] #NN+ to #Inf *$",
    g: 0,
    t: "Condition",
    r: "were-he",
    n: "@hasQuestionMark"
  },
  {
    m: "^[had] #NN+ (#Adv|not)+? (#Past && @hasQuestionMark)$",
    g: 0,
    t: "Aux",
    r: "had-q-end",
    n: "@hasComma"
  },
  {
    m: "^[had] #NN+ (#Adv|not)+? #Past * @hasQuestionMark$",
    g: 0,
    t: "Aux",
    r: "had-q-obj",
    n: "@hasComma"
  },
  { m: "[this] #Adv+? #Mod #Adv+? #Inf", g: 0, t: "Pron", r: "this-modal-subj" },
  ...["read", "put"].map((word) => ({
    m: `(has|have|had) (#Adv|not)+? [${word}]`,
    g: 0,
    t: "Part",
    r: "perf-invar"
  })),
  { m: "(which|what|whose) [%Noun|Verb%] #Pron", g: 0, t: "NN", r: "embed-wh-obj" },
  { m: "(which|what|whose) [%Plural|Verb%] #Pron", g: 0, t: "Plur", r: "embed-wh-pl" },
  {
    m: "#Pers and #Pers [(%Noun|Verb% && !@isTitleCase && !@isUpperCase)]$",
    g: 0,
    t: "Inf",
    r: "joint-subj-verb"
  },
  ...["near", "on", "under", "beside", "behind"].flatMap((word) => [
    {
      m: `#Plur [${word}] #Det #Adj+? #NN [%Noun|Verb%]$`,
      g: 0,
      t: "Prep",
      r: "subj-loc"
    },
    {
      m: `#Plur [${word}] #Det #Adj+? #NN [%Noun|Verb%]$`,
      g: 1,
      t: "Inf",
      r: "subj-loc-verb"
    }
  ]),
  {
    m: "(has|have|had) (#Adv|not)+? #Past (and|or) #Adv+? [drunk]",
    g: 0,
    t: "Part",
    r: "coord-drunk"
  },
  { m: "(drew && #V)", t: "Past", r: "drew-a-picture" }
];
var matches = expand_rules_default(rules);
var model_default4 = {
  two: {
    matches
  }
};

// node_modules/compromise/src/2-two/postTagger/model/second-pass.js
var noun2 = "(#NN && !#Poss && !@hasComma)";
var modifiers2 = "(#Det|#Poss)? #Adv+? #Adj+?";
var subject2 = `${modifiers2} ${noun2}+`;
var predicate2 = "#Adv+? not? (#V && !#Ger && !#Prt)";
var seatedQuestion = "^(which|what) #Adj+? #NN (did|does|do|#Mod) #Pron [sit] [on]$";
var rules2 = [
  ...[
    ["%Noun|Verb%", "#Inf"],
    ["%Plural|Verb%", "#Pres"],
    ["thanks", "#Pres"]
  ].map(([target, verb]) => ({
    m: `(#NN && @hasComma) #NN (and|or) [(${target} && ${verb})]`,
    g: 0,
    t: "NN",
    n: "#Cop",
    r: "noun-list"
  })),
  ...["before", "after", "since", "until", "till", "as", "than", "when", "whereas"].flatMap((word) => [
    { m: `[${word}] ${subject2} ${predicate2}`, g: 0, t: "Conj", r: `${word}-clause` },
    {
      m: `[${word}] ${subject2} (from|of|with|in|on|at|beside|near) ${subject2} ${predicate2}`,
      g: 0,
      t: "Conj",
      r: `${word}-mod-subj`
    }
  ]),
  ...["before", "after", "until", "when", "while"].map((word) => ({
    m: `^[${word}] ${subject2} and ${subject2} ${predicate2}`,
    g: 0,
    t: "Conj",
    r: `${word}-joint-subj`
  })),
  { m: `@hasComma [for] ${subject2} ${predicate2}`, g: 0, t: "Conj", r: "causal-for" },
  ...["above", "below", "under", "over", "beside", "behind", "against", "outside", "inside", "near"].map((word) => ({
    m: `[(${word} && !#V)] (#Det|#Poss|#Pron|#Prop)`,
    g: 0,
    t: "Prep",
    r: `${word}-space-obj`
  })),
  {
    m: "(#V && !#Aux && !#Mod && !do && !does && !did && !have && !has && !had) [like] (#NN|#Det|#Poss)",
    g: 0,
    t: "Prep",
    r: "like-like"
  },
  {
    m: `(#V && !#Aux && !#Mod && !do && !does && !did && !have && !has && !had) [like] ${subject2} ${predicate2}`,
    g: 0,
    t: "Conj",
    r: "manner-like"
  },
  { m: seatedQuestion, g: 0, u: "PhrV", r: "sit-q-unphr" },
  { m: seatedQuestion, g: 1, t: "Prep", r: "sit-q-prep" },
  { m: "(#TxtNum && #Date) #TxtNum", t: "Date", r: "textvalue-date" },
  {
    m: "(#Past && @hasComma) and [%Adj|Past%] #Adv+?$",
    g: 0,
    t: "Past",
    r: "past-list"
  },
  ...["do", "does", "did", "#Mod"].map((aux) => ({
    m: `${aux} [(this|that|these|those)] #Adv+? #Inf`,
    hook: aux,
    g: 0,
    t: "Pron",
    r: "dem-q"
  })),
  {
    m: "[this] #Adv+? (#Pres && !#Inf && !#Ger)",
    g: 0,
    t: "Pron",
    r: "this-finite-subj"
  },
  {
    m: "being #Adv+? [%Adj|Past%] (and|or) #Adv+? (#Past|#Part)",
    g: 0,
    t: "Past",
    r: "coord-pass"
  },
  {
    m: "(#NN && @hasComma) [including] all? #Det? #Card+? #Adv+? #Adj+? #NN",
    g: 0,
    t: "Prep",
    r: "including-list"
  },
  {
    m: "^(can|could|will|would) you (#Adv|not)+? [(#Inf && @hasComma)] please$",
    g: 0,
    t: "Imp",
    r: "req-verb-comma"
  },
  {
    m: "^(can|could|will|would) you (#Adv|not)+? [#Inf] * @hasComma please$",
    g: 0,
    t: "Imp",
    r: "req-obj-comma"
  },
  { m: "[(will && @isTitleCase)] #Past", g: 0, t: "First", r: "will-past-subj" },
  { m: "%Person|Verb% (the && #Pers) #Pers", t: "Pers", r: "known-nickname" },
  {
    m: "#Imp #Det #NN+ [%Adj|Past%]",
    g: 0,
    t: "Adj",
    r: "lid-closed"
  }
];
var second_pass_default = expand_rules_default(rules2);

// node_modules/compromise/src/2-two/postTagger/compute/index.js
var net = null;
var secondNet = null;
var secondPass2 = function(sentences, world2) {
  const { methods: methods17 } = world2;
  secondNet ||= methods17.one.buildNet(second_pass_default, world2);
  const found = methods17.one.bulkMatch(sentences, secondNet, methods17);
  methods17.one.bulkTagger(found, sentences, world2);
};
var postTagger = function(view) {
  const { world: world2 } = view;
  const { model: model5, methods: methods17 } = world2;
  net ||= methods17.one.buildNet(model5.two.matches, world2);
  const sentences = view.docs;
  const clauses = methods17.two.quickSplit(sentences);
  methods17.two.leftRight(clauses, model5.two.leftRight, world2);
  const found = methods17.one.bulkMatch(clauses, net, methods17);
  methods17.one.bulkTagger(found, clauses, world2);
  secondPass2(sentences, world2);
  view.uncache();
  view.unfreeze();
  return view;
};
var tagger2 = (view) => view.compute(["freeze", "lexicon", "preTagger", "postTagger", "unfreeze"]);
var compute_default11 = { postTagger, tagger: tagger2 };

// node_modules/compromise/src/2-two/postTagger/api.js
var round = (n3) => Math.round(n3 * 100) / 100;
function api_default11(View2) {
  View2.prototype.confidence = function() {
    let sum = 0;
    let count = 0;
    this.docs.forEach((terms) => {
      terms.forEach((term) => {
        count += 1;
        sum += term.confidence || 1;
      });
    });
    if (count === 0) {
      return 1;
    }
    return round(sum / count);
  };
  View2.prototype.tagger = function() {
    return this.compute(["tagger"]);
  };
}

// node_modules/compromise/src/2-two/postTagger/plugin.js
var plugin2 = {
  api: api_default11,
  compute: compute_default11,
  model: model_default4,
  hooks: ["postTagger"]
};
var plugin_default16 = plugin2;

// node_modules/compromise/src/2-two/lazy/maybeMatch.js
var getWords = function(net2) {
  return Object.keys(net2.hooks).filter((w) => !w.startsWith("#") && !w.startsWith("%"));
};
var maybeMatch = function(doc, net2) {
  const words = getWords(net2);
  if (words.length === 0) {
    return doc;
  }
  if (!doc._cache) {
    doc.cache();
  }
  const cache2 = doc._cache;
  return doc.filter((_m, i3) => {
    return words.some((str) => cache2[i3].has(str));
  });
};
var maybeMatch_default = maybeMatch;

// node_modules/compromise/src/2-two/lazy/lazyParse.js
var lazyParse = function(input, reg) {
  let net2 = reg;
  if (typeof reg === "string") {
    net2 = this.buildNet([{ match: reg }]);
  }
  const doc = this.tokenize(input);
  const m2 = maybeMatch_default(doc, net2);
  if (m2.found) {
    m2.compute(["index", "tagger"]);
    return m2.match(reg);
  }
  return doc.none();
};
var lazyParse_default = lazyParse;

// node_modules/compromise/src/2-two/lazy/plugin.js
var plugin_default17 = {
  lib: {
    lazy: lazyParse_default
  }
};

// node_modules/compromise/src/2-two/swap/api/swap-verb.js
var matchVerb = function(m2, lemma) {
  const conjugate2 = m2.methods.two.transform.verb.conjugate;
  const all4 = conjugate2(lemma, m2.model);
  if (m2.has("#Gerund")) {
    return all4.Gerund;
  }
  if (m2.has("#PastTense")) {
    return all4.PastTense;
  }
  if (m2.has("#PresentTense")) {
    return all4.PresentTense;
  }
  if (m2.has("#Gerund")) {
    return all4.Gerund;
  }
  return lemma;
};
var swapVerb = function(vb3, lemma) {
  let str = lemma;
  vb3.forEach((m2) => {
    if (!m2.has("#Infinitive")) {
      str = matchVerb(m2, lemma);
    }
    m2.replaceWith(str);
  });
  return vb3;
};
var swap_verb_default = swapVerb;

// node_modules/compromise/src/2-two/swap/api/swap.js
var swapNoun = function(m2, lemma) {
  let str = lemma;
  if (m2.has("#Plural")) {
    const toPlural = m2.methods.two.transform.noun.toPlural;
    str = toPlural(lemma, m2.model);
  }
  m2.replaceWith(str, { possessives: true });
};
var swapAdverb = function(m2, lemma) {
  const { toAdverb: toAdverb2 } = m2.methods.two.transform.adjective;
  const str = lemma;
  const adv = toAdverb2(str);
  if (adv) {
    m2.replaceWith(adv);
  }
};
var swapAdjective = function(m2, lemma) {
  const { toComparative: toComparative3, toSuperlative: toSuperlative3 } = m2.methods.two.transform.adjective;
  let str = lemma;
  if (m2.has("#Comparative")) {
    str = toComparative3(str, m2.model);
  } else if (m2.has("#Superlative")) {
    str = toSuperlative3(str, m2.model);
  }
  if (str) {
    m2.replaceWith(str);
  }
};
var swap = function(from, to, tag) {
  let reg = from.split(/ /g).map((str) => str.toLowerCase().trim());
  reg = reg.filter((str) => str);
  reg = reg.map((str) => `{${str}}`).join(" ");
  let m2 = this.match(reg);
  if (tag) {
    m2 = m2.if(tag);
  }
  if (m2.has("#Verb")) {
    return swap_verb_default(m2, to);
  }
  if (m2.has("#Noun")) {
    return swapNoun(m2, to);
  }
  if (m2.has("#Adverb")) {
    return swapAdverb(m2, to);
  }
  if (m2.has("#Adjective")) {
    return swapAdjective(m2, to);
  }
  return this;
};
var swap_default = swap;

// node_modules/compromise/src/2-two/swap/plugin.js
var api4 = function(View2) {
  View2.prototype.swap = swap_default;
};
var plugin_default18 = {
  api: api4
};

// node_modules/compromise/src/2-two/left-right/model/_lib.js
var context = /^(?:#[A-Za-z][A-Za-z0-9]*|[\p{L}\p{N}][\p{L}\p{N}'’-]*)$/u;
var tagName = /^!?#[a-z][a-z0-9]*$/i;
var parseContext = (source, fail) => {
  const alternatives = source.startsWith("(") && source.endsWith(")");
  const values = alternatives ? source.slice(1, -1).split("|") : [source];
  if (alternatives && values.length < 2 || values.some((value) => !context.test(value))) {
    fail();
  }
  const words = new Set;
  const tags2 = [];
  values.forEach((value) => {
    if (value.startsWith("#")) {
      tags2.push(value.slice(1));
    } else {
      words.add(value);
    }
  });
  return { words, tags: tags2 };
};
var parse4 = (word, source) => {
  const fail = () => {
    throw new Error(`Invalid left-right rule for "${word}": ${source}. Expected "[pre] _ [post] -> #Tag | !#Tag".`);
  };
  if (typeof source !== "string") {
    fail();
  }
  const parts = source.split("->").map((s3) => s3.trim());
  if (parts.length !== 2) {
    fail();
  }
  const actions = parts[1].split("|").map((s3) => s3.trim()).map((action) => {
    if (!tagName.test(action)) {
      fail();
    }
    if (action.startsWith("!")) {
      return { unTag: action.slice(2) };
    }
    return { tag: action.slice(1) };
  });
  const terms = parts[0].split(/\s+/);
  const index3 = terms.indexOf("_");
  if (index3 < 0 || index3 > 1 || terms.length - index3 > 2) {
    fail();
  }
  const rule = { actions, reason: `${source}` };
  if (index3 === 1) {
    let pre = terms[0];
    if (pre.startsWith("^")) {
      pre = pre.slice(1);
      rule.start = pre ? 1 : 0;
    }
    if (pre) {
      rule.pre = parseContext(pre, fail);
    }
  }
  if (index3 < terms.length - 1) {
    let post = terms[index3 + 1];
    if (post.endsWith("$")) {
      post = post.slice(0, -1);
      rule.end = post ? 1 : 0;
    }
    if (post) {
      rule.post = parseContext(post, fail);
    }
  }
  return rule;
};
var compile = (rules3) => Object.fromEntries(Object.entries(rules3).map(([word, entries]) => {
  if (!Array.isArray(entries)) {
    throw new Error(`Left-right rules for "${word}" must be an array.`);
  }
  let key = word;
  if (word.startsWith("#")) {
    key = word.slice(1);
  } else if (word.startsWith("%") && word.endsWith("%")) {
    key = word.slice(1, -1);
  }
  return [key, entries.map((source) => parse4(word, _lib_default3(source)))];
}));
var _lib_default4 = compile;

// node_modules/compromise/src/2-two/left-right/model/by-word.js
var rules3 = {
  air: [
    "_ force -> #NN"
  ],
  said: [
    "the _ #NN -> #Adj"
  ],
  still: [
    "#Cop _ (in|#Ger|#Adj) -> #Adv",
    "_ (#Adj|#V) -> #Adv"
  ],
  so: [
    "_ #Adj -> #Adv",
    "do _ -> #Adv",
    "_ #NN -> #Conj"
  ],
  way: [
    "_ (#Comp|#Adj) -> #Adv"
  ],
  all: [
    "_ #V -> #Adv",
    "assign _ (#Pres|#Plur) -> #Det"
  ],
  even: [
    "_ (#V|#Comp|#Det|#Poss) -> #Adv"
  ],
  later: [
    "_ #Pres -> #Adv"
  ],
  enough: [
    "#Adj _ -> #Adv"
  ],
  least: [
    "_ #Adj -> #Adv",
    "#Det _ -> #Adv"
  ],
  sun: [
    "_ #Date -> #WeekDay",
    "#Det _ -> #Sing"
  ],
  more: [
    "_ #NN -> #Adj",
    "(the|any) _ -> #Sing"
  ],
  u: [
    "#Conj _ -> #Pron",
    "_ #V -> #Pron"
  ],
  half: [
    "#Adv _ -> #Frac",
    "_ the -> #Frac",
    "#Det _ #Ord -> #Value"
  ],
  second: [
    "#Card _ -> #Unit",
    "_ #NN -> #Ord"
  ],
  will: [
    "_ #Inf -> #Mod",
    "^ _ #Past -> #First"
  ],
  march: [
    "#Mod _ -> #Inf",
    "(in|by|before|during|on|until|after|of|within|all) _ -> #Month",
    "(early|late|mid) _ -> #Month",
    "_ #Adv -> #V"
  ],
  may: [
    "_ be -> #V",
    "(early|late|mid) _ -> #Month",
    "_ #Adv -> #V"
  ],
  open: [
    "_ #Det -> #Inf"
  ],
  be: [
    "will _ #Past -> #Aux",
    "^ _ #Adj -> #Imp"
  ],
  about: [
    "#Prep _ -> #Adv"
  ],
  plenty: [
    "_ of -> #Uncountable"
  ],
  no: [
    "#V _ -> #Neg"
  ],
  turkey: [
    "(eat|ate|eating|roast|roasted|thanksgiving) _ -> #Uncountable | !#Place",
    "_ (roast|dinner|sandwich|burger) -> #Uncountable | !#Place",
    "(#Place|in|near|nearby|to|from) _ -> #Country"
  ],
  that: [
    "^ _ #Cop -> #Pron",
    "#V _ #Pron -> #Conj",
    "#NN _ #Cop -> #Conj"
  ],
  like: [
    "nothing _ -> #Prep",
    "^ _ #Det -> #Prep"
  ],
  enduring: [
    "_ (symbols|legacy|legacies|appeal|influence|value|values) -> #Adj"
  ],
  running: [
    "(have|has|had|#Det|#Poss) _ water -> #Adj"
  ],
  wit: [
    "_ (me|it) -> #Prep"
  ],
  leads: [
    "_ (to|from) -> #Pres",
    "(that|this) _ -> #Pres"
  ],
  look: [
    "_ #Adj -> #Pres",
    "^ _ #NN -> #Imp"
  ],
  finish: [
    "_ #Ger -> #Inf"
  ],
  help: [
    "_ #Ger -> #Inf",
    "^ _ #NN -> #Imp"
  ],
  right: [
    "_ (before|after|in|into|to|toward) -> #Adv"
  ],
  there: [
    "(always|nearly|barely|practically) _ -> #Adj"
  ],
  mine: [
    "(then|than) _ -> #Poss"
  ],
  sorry: [
    "(say|says|said) _ -> #Expr"
  ],
  wed: [
    "(in|by|before|during|on|until|after|of|within|all) _ -> #WeekDay"
  ],
  quarter: [
    "#Det _ #Ord -> #Value"
  ],
  kind: [
    "(#Det|#Comp|new|different) _ of -> #NN",
    "same _ of -> #NN",
    "(#Det|#Comp|new|different) _ $ -> #NN"
  ],
  close: [
    "#Det _ #NN -> #Adj",
    "#Det _ $ -> #NN"
  ],
  sat: [
    "(in|by|before|during|on|until|after|of|within|all) _ -> #WeekDay",
    "^ _ #Date -> #WeekDay"
  ],
  read: [
    "^(he|she|it|#Pers) _ -> #Past"
  ],
  stay: [
    "^ _ (out|away|back) -> #Imp",
    "^ _ #Adj -> #Imp"
  ],
  keep: [
    "^ _ #Adj -> #Imp"
  ],
  shoot: [
    "^ _ $ -> #Expr"
  ],
  seconds: [
    "#Value _ -> #Plur | !#Value"
  ],
  premier: [
    "the _ #NN -> #Adj"
  ],
  frequent: [
    "#Pron _ #Det -> #Inf"
  ],
  google: [
    "^ _ #Pron -> #Inf"
  ],
  left: [
    "even _ $ -> #Past"
  ],
  since: [
    "(has|have|had) _ #Past -> #Adv"
  ],
  time: [
    "had _ $ -> #NN"
  ],
  closing: [
    "#Cop _ -> #Ger"
  ],
  growing: [
    "#Cop _ -> #Ger"
  ],
  soon: [
    "closing _ $ -> #Adv"
  ],
  penny: [
    "a _ $ -> #Currency"
  ],
  next: [
    "#Time _ (sun|#WeekDay) -> #Date"
  ],
  to: [
    "start _ finish -> #Prep"
  ],
  in: [
    "_ prayer -> #Prep"
  ],
  pope: [
    "_ #Pers -> #Hon"
  ],
  prince: [
    "_ #Prop -> #Hon"
  ],
  born: [
    "being _ -> #Past"
  ],
  ya: [
    "(are|#Mod|see|do|for) _ -> #Pron"
  ],
  after: [
    "(shortly|soon|long) _ $ -> #Adv"
  ],
  yet: [
    "#Past _ $ -> #Adv"
  ],
  me: [
    "#Past _ #NN -> #Poss"
  ]
};
var compounds = {
  "can|will|may": "the _ -> #Sing",
  "foot|feet": "#Value _ -> #Unit",
  "shit|damn": "^ _ them -> #Inf",
  "much|super|pretty": "_ #Adj -> #Adv",
  "bit|must|while": "a _ -> #Sing",
  "k|gb|pa|ft|m": "#Value _ -> #Unit",
  "sound|sounds|looks": "_ #Adj -> #Pres",
  "start|stop|starts|stops|begin|begins": "_ #Ger -> #V",
  "start|stop|end|make": "help _ -> #Inf",
  "start|stop": "_ #Ger -> #Inf",
  "start|stop|ask|wear|pay|show|watch|act|fix|kill|turn|try|win": "^ _ #NN -> #Imp",
  "eastern|mountain|pacific|central|est|pst|gmt": "#Time _ -> #Timezone",
  "dance|rock|rap|swing": "_ (music|class|lesson|night|party|festival|league|ceremony) -> #NN",
  "buck|bucks|grand": "#Value _ -> #Currency",
  "square|cubic": "#Value _ #Unit -> #Unit",
  "just|alone": "#Cop _ $ -> #Adj",
  "go|come": "^ _ home -> #Imp",
  "ok|alright|hell|anyways": "^ _ -> #Expr",
  "dude|man|girl": "^ _ #Pron -> #Expr",
  "un|contra|extra|inter|intra|macro|micro|mid|mis|mono|multi|pre|sub|tri|ex": "_ #Adj -> #Adj | #Prefix",
  "over|under": "(is|was|were) _ #Past -> #Adv",
  "shit|damn|fuck": "_ (#Det|#Poss|them) -> #Verb",
  "poor|weary|public": "the _ #Verb-> #Noun"
};
Object.entries(compounds).forEach(([words, rule]) => {
  words.split("|").forEach((word) => {
    rules3[word] ||= [];
    rules3[word].push(rule);
  });
});
var by_word_default = rules3;

// node_modules/compromise/src/2-two/left-right/model/by-tag.js
var rules4 = {
  "#Person": [
    "(a|an) _ $ -> !#Pers"
  ],
  "#ProperNoun": [
    "in _ -> #Place"
  ],
  "#PastTense": [
    "well _ -> #Adj",
    "(over|under) _ -> #Adj"
  ],
  "#Gerund": [
    "as _ as -> #Adj",
    "more _ than -> #Adj",
    "(so|very|extremely) _ -> #Adj",
    "#Det _ #NN -> #Adj",
    "_ #Mod -> #Activity",
    "#Inf _ #Pres -> #Noun"
  ],
  "#Adjective": [
    "(#Det|#Adj) _ #Cop -> #NN",
    "no _ #Mod -> #NN",
    "a _ #Prep -> #NN",
    "#Cop _ (well|badly|quickly|slowly) -> #V",
    "the _ #Det -> #NN"
  ],
  "#Participle": [
    "(the|those|these|a|an) _ #NN -> #Adj"
  ],
  "#Verb": [
    "(a|an|the) _ of -> #NN",
    "(become|became|becoming|becomes) _ -> #Adj"
  ],
  "#Singular": [
    "(the|these) _ (were|are) -> #Plur",
    "#Det _ said -> #Actor"
  ],
  "#Infinitive": [
    "(in|about) _ -> #Sing",
    "(any|no) _ -> #NN",
    "as _ as -> #Adj",
    "^(somebody|everybody) _ -> #Imp",
    "^never _ -> #Imp",
    "^ _ #Ger -> #Imp",
    "much _ -> #NN"
  ],
  "#PresentTense": [
    "(taught|teaches|learns|learned) _ -> #NN",
    "(many|any|some|several) _ for -> #NN",
    "whose _ #Cop -> #NN"
  ],
  "#Abbreviation": [
    "#Value _ -> #Unit"
  ],
  "#FirstName": [
    "#First _ -> #Last"
  ],
  "#Cardinal": [
    "_ #Month -> #Date"
  ]
};
var by_tag_default = rules4;

// node_modules/compromise/src/2-two/left-right/model/by-switch.js
var rules5 = {
  "%Adj|Gerund%": [
    "_ #Det -> #Ger",
    "#Poss _ #NN -> #Adj"
  ],
  "%Adj|Noun%": [
    "#Poss _ #NN -> #Adj",
    "#Det _ #Conj -> #NN"
  ],
  "%Noun|Verb%": [
    "to _ #Prep -> #Inf",
    "(which|what|whose) _ #Pron -> #NN",
    "which _ #NN -> #Inf",
    "^ _ #Url -> #Imp",
    "^ _ to -> #Imp"
  ],
  "%Plural|Verb%": [
    "(which|what|whose) _ #Pron -> #Plur",
    "#Ger _ -> #Plur",
    "and _ #Ger -> #Plur"
  ],
  "%Person|Verb%": [
    "_ (will|had|has|said|says|told|did|learned|wants|wanted) -> #Pers"
  ],
  "%Person|Place%": [
    "_ (harbor|harbour|pier|town|city|place|dump|landfill) -> #Place",
    "(west|east|north|south) _ -> #Place"
  ],
  "%Adj|Present%": [
    "(slowly|quickly) _ -> #V"
  ]
};
var by_switch_default = rules5;

// node_modules/compromise/src/2-two/left-right/model/index.js
var model_default5 = {
  two: {
    leftRight: {
      byWord: _lib_default4(by_word_default),
      byTag: _lib_default4(by_tag_default),
      bySwitch: _lib_default4(by_switch_default)
    }
  }
};

// node_modules/compromise/src/2-two/left-right/methods/_lib.js
var matches2 = (term, context2) => {
  if (context2 === undefined || context2 === "") {
    return true;
  }
  if (!term) {
    return false;
  }
  if (typeof context2 === "string") {
    if (context2.startsWith("#")) {
      return term.tags.has(context2.slice(1));
    }
    return term.normal === context2;
  }
  if (context2.words.has(term.normal)) {
    return true;
  }
  for (let i3 = 0;i3 < context2.tags.length; i3 += 1) {
    if (term.tags.has(context2.tags[i3])) {
      return true;
    }
  }
  return false;
};
var _lib_default5 = matches2;

// node_modules/compromise/src/2-two/left-right/methods/_actions.js
var apply = (term, rule, world2) => {
  const { setTag: setTag2, unTag: unTag2 } = world2.methods.one;
  const terms = [term];
  const reason2 = "2-left-right: " + (rule.reason || "");
  const actions = rule.actions || [rule];
  for (let i3 = 0;i3 < actions.length; i3 += 1) {
    const action = actions[i3];
    if (action.unTag) {
      unTag2(terms, action.unTag, world2.model.one.tagSet);
      continue;
    }
    setTag2(terms, action.tag, world2, rule.safe, reason2);
    if (action.tag === "Noun") {
      const tag = world2.methods.two.looksPlural(term.text) ? "Plural" : "Singular";
      setTag2(terms, tag, world2, rule.safe, reason2);
    }
  }
};
var _actions_default = apply;

// node_modules/compromise/src/2-two/left-right/methods/index.js
var collect = (entry, terms, i3, pending) => {
  if (!entry) {
    return;
  }
  const bucket = Array.isArray(entry) ? entry : [entry];
  for (let r2 = 0;r2 < bucket.length; r2 += 1) {
    const rule = bucket[r2];
    if (rule.start !== undefined && i3 !== rule.start) {
      continue;
    }
    if (rule.end !== undefined && i3 !== terms.length - 1 - rule.end) {
      continue;
    }
    if (_lib_default5(terms[i3 - 1], rule.pre) && _lib_default5(terms[i3 + 1], rule.post)) {
      pending.push([terms[i3], rule]);
    }
  }
};
var leftRight = (document, { byWord: byWord2, byTag, bySwitch = {} }, world2) => {
  const pending = [];
  document.forEach((terms) => {
    for (let i3 = 0;i3 < terms.length; i3 += 1) {
      const term = terms[i3];
      if (Object.hasOwn(byWord2, term.normal)) {
        collect(byWord2[term.normal], terms, i3, pending);
      }
      term.tags.forEach((tag) => {
        if (Object.hasOwn(byTag, tag)) {
          collect(byTag[tag], terms, i3, pending);
        }
      });
      if (term.switch && Object.hasOwn(bySwitch, term.switch)) {
        collect(bySwitch[term.switch], terms, i3, pending);
      }
    }
  });
  pending.forEach(([term, rule]) => _actions_default(term, rule, world2));
};
var methods17 = { two: { leftRight } };
var methods_default10 = methods17;

// node_modules/compromise/src/2-two/left-right/plugin.js
var plugin3 = {
  model: model_default5,
  methods: methods_default10
};
var plugin_default19 = plugin3;

// node_modules/compromise/src/two.js
one_default.plugin(plugin_default14);
one_default.plugin(plugin_default15);
one_default.plugin(plugin_default16);
one_default.plugin(plugin_default17);
one_default.plugin(plugin_default19);
one_default.plugin(plugin_default18);
var two_default = one_default;
export {
  two_default as compromise
};
