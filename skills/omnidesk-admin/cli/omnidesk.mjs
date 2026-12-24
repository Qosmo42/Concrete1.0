#!/usr/bin/env node
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../node_modules/handlebars/dist/cjs/handlebars/utils.js
var require_utils = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/utils.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.extend = extend;
    exports.indexOf = indexOf;
    exports.escapeExpression = escapeExpression;
    exports.isEmpty = isEmpty;
    exports.createFrame = createFrame;
    exports.blockParams = blockParams;
    exports.appendContextPath = appendContextPath;
    var escape = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#x27;",
      "`": "&#x60;",
      "=": "&#x3D;"
    };
    var badChars = /[&<>"'`=]/g;
    var possible = /[&<>"'`=]/;
    function escapeChar(chr) {
      return escape[chr];
    }
    function extend(obj) {
      for (var i = 1; i < arguments.length; i++) {
        for (var key in arguments[i]) {
          if (Object.prototype.hasOwnProperty.call(arguments[i], key)) {
            obj[key] = arguments[i][key];
          }
        }
      }
      return obj;
    }
    var toString = Object.prototype.toString;
    exports.toString = toString;
    var isFunction = function isFunction2(value) {
      return typeof value === "function";
    };
    if (isFunction(/x/)) {
      exports.isFunction = isFunction = function(value) {
        return typeof value === "function" && toString.call(value) === "[object Function]";
      };
    }
    exports.isFunction = isFunction;
    var isArray = Array.isArray || function(value) {
      return value && typeof value === "object" ? toString.call(value) === "[object Array]" : false;
    };
    exports.isArray = isArray;
    function indexOf(array, value) {
      for (var i = 0, len = array.length; i < len; i++) {
        if (array[i] === value) {
          return i;
        }
      }
      return -1;
    }
    function escapeExpression(string) {
      if (typeof string !== "string") {
        if (string && typeof string.toHTML === "function") {
          return string.toHTML();
        } else if (string == null) {
          return "";
        } else if (!string) {
          return string + "";
        }
        string = "" + string;
      }
      if (!possible.test(string)) {
        return string;
      }
      return string.replace(badChars, escapeChar);
    }
    function isEmpty(value) {
      if (!value && value !== 0) {
        return true;
      } else if (isArray(value) && value.length === 0) {
        return true;
      } else {
        return false;
      }
    }
    function createFrame(object) {
      var frame = extend({}, object);
      frame._parent = object;
      return frame;
    }
    function blockParams(params, ids) {
      params.path = ids;
      return params;
    }
    function appendContextPath(contextPath, id) {
      return (contextPath ? contextPath + "." : "") + id;
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/exception.js
var require_exception = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/exception.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    var errorProps = ["description", "fileName", "lineNumber", "endLineNumber", "message", "name", "number", "stack"];
    function Exception(message, node) {
      var loc = node && node.loc, line = void 0, endLineNumber = void 0, column = void 0, endColumn = void 0;
      if (loc && loc.start) {
        line = loc.start.line;
        column = loc.start.column;
        if (loc.end) {
          endLineNumber = loc.end.line;
          endColumn = loc.end.column;
        }
        message += " - " + line + ":" + column;
      }
      var tmp = Error.prototype.constructor.call(this, message);
      for (var idx = 0; idx < errorProps.length; idx++) {
        this[errorProps[idx]] = tmp[errorProps[idx]];
      }
      if (Error.captureStackTrace) {
        Error.captureStackTrace(this, Exception);
      }
      try {
        if (loc) {
          this.lineNumber = line;
          this.endLineNumber = endLineNumber;
          if (Object.defineProperty) {
            Object.defineProperty(this, "column", {
              value: column,
              enumerable: true
            });
            Object.defineProperty(this, "endColumn", {
              value: endColumn,
              enumerable: true
            });
          } else {
            this.column = column;
            this.endColumn = endColumn;
          }
        }
      } catch (nop) {
      }
    }
    Exception.prototype = new Error();
    exports["default"] = Exception;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/block-helper-missing.js
var require_block_helper_missing = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/block-helper-missing.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    var _utils = require_utils();
    exports["default"] = function(instance) {
      instance.registerHelper("blockHelperMissing", function(context, options) {
        var inverse = options.inverse, fn = options.fn;
        if (context === true) {
          return fn(this);
        } else if (context === false || context == null) {
          return inverse(this);
        } else if (_utils.isArray(context)) {
          if (context.length > 0) {
            if (options.ids) {
              options.ids = [options.name];
            }
            return instance.helpers.each(context, options);
          } else {
            return inverse(this);
          }
        } else {
          if (options.data && options.ids) {
            var data = _utils.createFrame(options.data);
            data.contextPath = _utils.appendContextPath(options.data.contextPath, options.name);
            options = { data };
          }
          return fn(context, options);
        }
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/each.js
var require_each = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/each.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _utils = require_utils();
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    function closeIterator(iterator) {
      try {
        var _close = iterator["return"];
        if (_utils.isFunction(_close)) {
          _close.call(iterator);
        }
      } catch (closeError) {
      }
    }
    exports["default"] = function(instance) {
      instance.registerHelper("each", function(context, options) {
        if (!options) {
          throw new _exception2["default"]("Must pass iterator to #each");
        }
        var fn = options.fn, inverse = options.inverse, i = 0, ret = "", data = void 0, contextPath = void 0;
        if (options.data && options.ids) {
          contextPath = _utils.appendContextPath(options.data.contextPath, options.ids[0]) + ".";
        }
        if (_utils.isFunction(context)) {
          context = context.call(this);
        }
        if (options.data) {
          data = _utils.createFrame(options.data);
        }
        function execIteration(field, index, last, value) {
          if (data) {
            data.key = field;
            data.index = index;
            data.first = index === 0;
            data.last = !!last;
            if (contextPath) {
              data.contextPath = contextPath + field;
            }
          }
          ret = ret + fn(value, {
            data,
            blockParams: _utils.blockParams([value, field], [contextPath + field, null])
          });
        }
        if (context && typeof context === "object") {
          if (_utils.isArray(context)) {
            for (var j = context.length; i < j; i++) {
              if (i in context) {
                execIteration(i, i, i === context.length - 1, context[i]);
              }
            }
          } else if (typeof Symbol === "function" && context[Symbol.iterator]) {
            var iterator = context[Symbol.iterator]();
            var current = iterator.next();
            while (!current.done) {
              var next = iterator.next();
              try {
                execIteration(i, i, next.done, current.value);
              } catch (e) {
                if (!next.done) {
                  closeIterator(iterator);
                }
                throw e;
              }
              current = next;
              i++;
            }
          } else {
            (function() {
              var priorKey = void 0;
              Object.keys(context).forEach(function(key) {
                if (priorKey !== void 0) {
                  execIteration(priorKey, i - 1, false, context[priorKey]);
                }
                priorKey = key;
                i++;
              });
              if (priorKey !== void 0) {
                execIteration(priorKey, i - 1, true, context[priorKey]);
              }
            })();
          }
        }
        if (i === 0) {
          ret = inverse(this);
        }
        return ret;
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/helper-missing.js
var require_helper_missing = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/helper-missing.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    exports["default"] = function(instance) {
      instance.registerHelper("helperMissing", function() {
        if (arguments.length === 1) {
          return void 0;
        } else {
          throw new _exception2["default"]('Missing helper: "' + arguments[arguments.length - 1].name + '"');
        }
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/if.js
var require_if = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/if.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _utils = require_utils();
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    exports["default"] = function(instance) {
      instance.registerHelper("if", function(conditional, options) {
        if (arguments.length != 2) {
          throw new _exception2["default"]("#if requires exactly one argument");
        }
        if (_utils.isFunction(conditional)) {
          conditional = conditional.call(this);
        }
        if (!options.hash.includeZero && !conditional || _utils.isEmpty(conditional)) {
          return options.inverse(this);
        } else {
          return options.fn(this);
        }
      });
      instance.registerHelper("unless", function(conditional, options) {
        if (arguments.length != 2) {
          throw new _exception2["default"]("#unless requires exactly one argument");
        }
        return instance.helpers["if"].call(this, conditional, {
          fn: options.inverse,
          inverse: options.fn,
          hash: options.hash
        });
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/log.js
var require_log = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/log.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    exports["default"] = function(instance) {
      instance.registerHelper("log", function() {
        var args = [void 0], options = arguments[arguments.length - 1];
        for (var i = 0; i < arguments.length - 1; i++) {
          args.push(arguments[i]);
        }
        var level = 1;
        if (options.hash.level != null) {
          level = options.hash.level;
        } else if (options.data && options.data.level != null) {
          level = options.data.level;
        }
        args[0] = level;
        instance.log.apply(instance, args);
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/lookup.js
var require_lookup = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/lookup.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    exports["default"] = function(instance) {
      instance.registerHelper("lookup", function(obj, field, options) {
        if (!obj) {
          return obj;
        }
        return options.lookupProperty(obj, field);
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers/with.js
var require_with = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers/with.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _utils = require_utils();
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    exports["default"] = function(instance) {
      instance.registerHelper("with", function(context, options) {
        if (arguments.length != 2) {
          throw new _exception2["default"]("#with requires exactly one argument");
        }
        if (_utils.isFunction(context)) {
          context = context.call(this);
        }
        var fn = options.fn;
        if (!_utils.isEmpty(context)) {
          var data = options.data;
          if (options.data && options.ids) {
            data = _utils.createFrame(options.data);
            data.contextPath = _utils.appendContextPath(options.data.contextPath, options.ids[0]);
          }
          return fn(context, {
            data,
            blockParams: _utils.blockParams([context], [data && data.contextPath])
          });
        } else {
          return options.inverse(this);
        }
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/helpers.js
var require_helpers = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/helpers.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.registerDefaultHelpers = registerDefaultHelpers;
    exports.moveHelperToHooks = moveHelperToHooks;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _helpersBlockHelperMissing = require_block_helper_missing();
    var _helpersBlockHelperMissing2 = _interopRequireDefault(_helpersBlockHelperMissing);
    var _helpersEach = require_each();
    var _helpersEach2 = _interopRequireDefault(_helpersEach);
    var _helpersHelperMissing = require_helper_missing();
    var _helpersHelperMissing2 = _interopRequireDefault(_helpersHelperMissing);
    var _helpersIf = require_if();
    var _helpersIf2 = _interopRequireDefault(_helpersIf);
    var _helpersLog = require_log();
    var _helpersLog2 = _interopRequireDefault(_helpersLog);
    var _helpersLookup = require_lookup();
    var _helpersLookup2 = _interopRequireDefault(_helpersLookup);
    var _helpersWith = require_with();
    var _helpersWith2 = _interopRequireDefault(_helpersWith);
    function registerDefaultHelpers(instance) {
      _helpersBlockHelperMissing2["default"](instance);
      _helpersEach2["default"](instance);
      _helpersHelperMissing2["default"](instance);
      _helpersIf2["default"](instance);
      _helpersLog2["default"](instance);
      _helpersLookup2["default"](instance);
      _helpersWith2["default"](instance);
    }
    function moveHelperToHooks(instance, helperName, keepHelper) {
      if (instance.helpers[helperName]) {
        instance.hooks[helperName] = instance.helpers[helperName];
        if (!keepHelper) {
          instance.helpers[helperName] = void 0;
        }
      }
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/decorators/inline.js
var require_inline = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/decorators/inline.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    var _utils = require_utils();
    exports["default"] = function(instance) {
      instance.registerDecorator("inline", function(fn, props, container, options) {
        var ret = fn;
        if (!props.partials) {
          props.partials = {};
          ret = function(context, options2) {
            var original = container.partials;
            container.partials = _utils.extend({}, original, props.partials);
            var ret2 = fn(context, options2);
            container.partials = original;
            return ret2;
          };
        }
        props.partials[options.args[0]] = options.fn;
        return ret;
      });
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/decorators.js
var require_decorators = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/decorators.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.registerDefaultDecorators = registerDefaultDecorators;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _decoratorsInline = require_inline();
    var _decoratorsInline2 = _interopRequireDefault(_decoratorsInline);
    function registerDefaultDecorators(instance) {
      _decoratorsInline2["default"](instance);
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/logger.js
var require_logger = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/logger.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    var _utils = require_utils();
    var logger = {
      methodMap: ["debug", "info", "warn", "error"],
      level: "info",
      // Maps a given level value to the `methodMap` indexes above.
      lookupLevel: function lookupLevel(level) {
        if (typeof level === "string") {
          var levelMap = _utils.indexOf(logger.methodMap, level.toLowerCase());
          if (levelMap >= 0) {
            level = levelMap;
          } else {
            level = parseInt(level, 10);
          }
        }
        return level;
      },
      // Can be overridden in the host environment
      log: function log(level) {
        level = logger.lookupLevel(level);
        if (typeof console !== "undefined" && logger.lookupLevel(logger.level) <= level) {
          var method = logger.methodMap[level];
          if (!console[method]) {
            method = "log";
          }
          for (var _len = arguments.length, message = Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) {
            message[_key - 1] = arguments[_key];
          }
          console[method].apply(console, message);
        }
      }
    };
    exports["default"] = logger;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/internal/proto-access.js
var require_proto_access = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/internal/proto-access.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.createProtoAccessControl = createProtoAccessControl;
    exports.resultIsAllowed = resultIsAllowed;
    exports.isPrototypeConstructor = isPrototypeConstructor;
    exports.resetLoggedProperties = resetLoggedProperties;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _utils = require_utils();
    var _logger = require_logger();
    var _logger2 = _interopRequireDefault(_logger);
    var loggedProperties = /* @__PURE__ */ Object.create(null);
    function createProtoAccessControl(runtimeOptions) {
      var propertyWhiteList = /* @__PURE__ */ Object.create(null);
      propertyWhiteList["__proto__"] = false;
      _utils.extend(propertyWhiteList, runtimeOptions.allowedProtoProperties);
      var methodWhiteList = /* @__PURE__ */ Object.create(null);
      methodWhiteList["constructor"] = false;
      methodWhiteList["__defineGetter__"] = false;
      methodWhiteList["__defineSetter__"] = false;
      methodWhiteList["__lookupGetter__"] = false;
      methodWhiteList["__lookupSetter__"] = false;
      _utils.extend(methodWhiteList, runtimeOptions.allowedProtoMethods);
      return {
        properties: {
          whitelist: propertyWhiteList,
          defaultValue: runtimeOptions.allowProtoPropertiesByDefault
        },
        methods: {
          whitelist: methodWhiteList,
          defaultValue: runtimeOptions.allowProtoMethodsByDefault
        }
      };
    }
    function resultIsAllowed(result, protoAccessControl, propertyName) {
      if (typeof result === "function") {
        return checkWhiteList(protoAccessControl.methods, propertyName);
      } else {
        return checkWhiteList(protoAccessControl.properties, propertyName);
      }
    }
    function isPrototypeConstructor(parent, propertyName, result) {
      return propertyName === "constructor" && typeof result === "function" && parent === result.prototype;
    }
    function checkWhiteList(protoAccessControlForType, propertyName) {
      if (protoAccessControlForType.whitelist[propertyName] !== void 0) {
        return protoAccessControlForType.whitelist[propertyName] === true;
      }
      if (protoAccessControlForType.defaultValue !== void 0) {
        return protoAccessControlForType.defaultValue;
      }
      logUnexpecedPropertyAccessOnce(propertyName);
      return false;
    }
    function logUnexpecedPropertyAccessOnce(propertyName) {
      if (loggedProperties[propertyName] !== true) {
        loggedProperties[propertyName] = true;
        _logger2["default"].log("error", 'Handlebars: Access has been denied to resolve the property "' + propertyName + '" because it is not an "own property" of its parent.\nYou can add a runtime option to disable the check or this warning:\nSee https://handlebarsjs.com/api-reference/runtime-options.html#options-to-control-prototype-access for details');
      }
    }
    function resetLoggedProperties() {
      Object.keys(loggedProperties).forEach(function(propertyName) {
        delete loggedProperties[propertyName];
      });
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/base.js
var require_base = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/base.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.HandlebarsEnvironment = HandlebarsEnvironment;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _utils = require_utils();
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    var _helpers = require_helpers();
    var _decorators = require_decorators();
    var _logger = require_logger();
    var _logger2 = _interopRequireDefault(_logger);
    var _internalProtoAccess = require_proto_access();
    var VERSION = "4.7.10";
    exports.VERSION = VERSION;
    var COMPILER_REVISION = 8;
    exports.COMPILER_REVISION = COMPILER_REVISION;
    var LAST_COMPATIBLE_COMPILER_REVISION = 7;
    exports.LAST_COMPATIBLE_COMPILER_REVISION = LAST_COMPATIBLE_COMPILER_REVISION;
    var REVISION_CHANGES = {
      1: "<= 1.0.rc.2",
      // 1.0.rc.2 is actually rev2 but doesn't report it
      2: "== 1.0.0-rc.3",
      3: "== 1.0.0-rc.4",
      4: "== 1.x.x",
      5: "== 2.0.0-alpha.x",
      6: ">= 2.0.0-beta.1",
      7: ">= 4.0.0 <4.3.0",
      8: ">= 4.3.0"
    };
    exports.REVISION_CHANGES = REVISION_CHANGES;
    var objectType = "[object Object]";
    function HandlebarsEnvironment(helpers, partials, decorators) {
      this.helpers = helpers || {};
      this.partials = partials || {};
      this.decorators = decorators || {};
      _helpers.registerDefaultHelpers(this);
      _decorators.registerDefaultDecorators(this);
    }
    HandlebarsEnvironment.prototype = {
      constructor: HandlebarsEnvironment,
      logger: _logger2["default"],
      log: _logger2["default"].log,
      registerHelper: function registerHelper(name, fn) {
        if (_utils.toString.call(name) === objectType) {
          if (fn) {
            throw new _exception2["default"]("Arg not supported with multiple helpers");
          }
          _utils.extend(this.helpers, name);
        } else {
          this.helpers[name] = fn;
        }
      },
      unregisterHelper: function unregisterHelper(name) {
        delete this.helpers[name];
      },
      registerPartial: function registerPartial(name, partial) {
        if (_utils.toString.call(name) === objectType) {
          _utils.extend(this.partials, name);
        } else {
          if (typeof partial === "undefined") {
            throw new _exception2["default"]('Attempting to register a partial called "' + name + '" as undefined');
          }
          this.partials[name] = partial;
        }
      },
      unregisterPartial: function unregisterPartial(name) {
        delete this.partials[name];
      },
      registerDecorator: function registerDecorator(name, fn) {
        if (_utils.toString.call(name) === objectType) {
          if (fn) {
            throw new _exception2["default"]("Arg not supported with multiple decorators");
          }
          _utils.extend(this.decorators, name);
        } else {
          this.decorators[name] = fn;
        }
      },
      unregisterDecorator: function unregisterDecorator(name) {
        delete this.decorators[name];
      },
      /**
       * Reset the memory of illegal property accesses that have already been logged.
       * @deprecated should only be used in handlebars test-cases
       */
      resetLoggedPropertyAccesses: function resetLoggedPropertyAccesses() {
        _internalProtoAccess.resetLoggedProperties();
      }
    };
    var log = _logger2["default"].log;
    exports.log = log;
    exports.createFrame = _utils.createFrame;
    exports.logger = _logger2["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/safe-string.js
var require_safe_string = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/safe-string.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function SafeString(string) {
      this.string = string;
    }
    SafeString.prototype.toString = SafeString.prototype.toHTML = function() {
      return "" + this.string;
    };
    exports["default"] = SafeString;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/internal/wrapHelper.js
var require_wrapHelper = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/internal/wrapHelper.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.wrapHelper = wrapHelper;
    function wrapHelper(helper, transformOptionsFn) {
      if (typeof helper !== "function") {
        return helper;
      }
      var wrapper = function wrapper2() {
        var options = arguments[arguments.length - 1];
        arguments[arguments.length - 1] = transformOptionsFn(options);
        return helper.apply(this, arguments);
      };
      return wrapper;
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/runtime.js
var require_runtime = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/runtime.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.checkRevision = checkRevision;
    exports.template = template;
    exports.wrapProgram = wrapProgram;
    exports.resolvePartial = resolvePartial;
    exports.invokePartial = invokePartial;
    exports.noop = noop;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    function _interopRequireWildcard(obj) {
      if (obj && obj.__esModule) {
        return obj;
      } else {
        var newObj = {};
        if (obj != null) {
          for (var key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) newObj[key] = obj[key];
          }
        }
        newObj["default"] = obj;
        return newObj;
      }
    }
    var _utils = require_utils();
    var Utils = _interopRequireWildcard(_utils);
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    var _base = require_base();
    var _helpers = require_helpers();
    var _internalWrapHelper = require_wrapHelper();
    var _internalProtoAccess = require_proto_access();
    function checkRevision(compilerInfo) {
      var compilerRevision = compilerInfo && compilerInfo[0] || 1, currentRevision = _base.COMPILER_REVISION;
      if (compilerRevision >= _base.LAST_COMPATIBLE_COMPILER_REVISION && compilerRevision <= _base.COMPILER_REVISION) {
        return;
      }
      if (compilerRevision < _base.LAST_COMPATIBLE_COMPILER_REVISION) {
        var runtimeVersions = _base.REVISION_CHANGES[currentRevision], compilerVersions = _base.REVISION_CHANGES[compilerRevision];
        throw new _exception2["default"]("Template was precompiled with an older version of Handlebars than the current runtime. Please update your precompiler to a newer version (" + runtimeVersions + ") or downgrade your runtime to an older version (" + compilerVersions + ").");
      } else {
        throw new _exception2["default"]("Template was precompiled with a newer version of Handlebars than the current runtime. Please update your runtime to a newer version (" + compilerInfo[1] + ").");
      }
    }
    function template(templateSpec, env) {
      if (!env) {
        throw new _exception2["default"]("No environment passed to template");
      }
      if (!templateSpec || !templateSpec.main) {
        throw new _exception2["default"]("Unknown template object: " + typeof templateSpec);
      }
      templateSpec.main.decorator = templateSpec.main_d;
      env.VM.checkRevision(templateSpec.compiler);
      var templateWasPrecompiledWithCompilerV7 = templateSpec.compiler && templateSpec.compiler[0] === 7;
      function invokePartialWrapper(partial, context, options) {
        if (options.hash) {
          context = Utils.extend({}, context, options.hash);
          if (options.ids) {
            options.ids[0] = true;
          }
        }
        partial = env.VM.resolvePartial.call(this, partial, context, options);
        options.hooks = this.hooks;
        options.protoAccessControl = this.protoAccessControl;
        var result = env.VM.invokePartial.call(this, partial, context, options);
        if (result == null && Utils.isFunction(partial)) {
          throw new _exception2["default"]("The partial " + options.name + " returned no output: partials must return a string");
        }
        if (result == null && env.compile) {
          if (typeof partial !== "string") {
            throw new _exception2["default"]("The partial " + options.name + " could not be compiled: partials must be strings or functions returning strings");
          }
          options.partials[options.name] = env.compile(partial, templateSpec.compilerOptions, env);
          result = options.partials[options.name](context, options);
        }
        if (result != null) {
          if (options.indent) {
            var lines = result.split("\n");
            for (var i = 0, l = lines.length; i < l; i++) {
              if (!lines[i] && i + 1 === l) {
                break;
              }
              lines[i] = options.indent + lines[i];
            }
            result = lines.join("\n");
          }
          return result;
        } else {
          throw new _exception2["default"]("The partial " + options.name + " could not be compiled when running in runtime-only mode");
        }
      }
      var container = {
        strict: function strict(obj, name, loc) {
          if (!obj || !(name in obj)) {
            throw new _exception2["default"]('"' + name + '" not defined in ' + obj, {
              loc
            });
          }
          return container.lookupProperty(obj, name);
        },
        lookupProperty: function lookupProperty(parent, propertyName) {
          var result = parent[propertyName];
          if (result == null) {
            return result;
          }
          if (Object.prototype.hasOwnProperty.call(parent, propertyName) && !_internalProtoAccess.isPrototypeConstructor(parent, propertyName, result)) {
            return result;
          }
          if (_internalProtoAccess.resultIsAllowed(result, container.protoAccessControl, propertyName)) {
            return result;
          }
          return void 0;
        },
        lookup: function lookup(depths, name) {
          var len = depths.length;
          for (var i = 0; i < len; i++) {
            var result = depths[i] && container.lookupProperty(depths[i], name);
            if (result != null) {
              return result;
            }
          }
        },
        lambda: function lambda(current, context) {
          return typeof current === "function" ? current.call(context) : current;
        },
        escapeExpression: Utils.escapeExpression,
        invokePartial: invokePartialWrapper,
        fn: function fn(i) {
          var ret2 = templateSpec[i];
          ret2.decorator = templateSpec[i + "_d"];
          return ret2;
        },
        programs: [],
        program: function program(i, data, declaredBlockParams, blockParams, depths) {
          var programWrapper = this.programs[i], fn = this.fn(i);
          if (data || depths || blockParams || declaredBlockParams) {
            programWrapper = wrapProgram(this, i, fn, data, declaredBlockParams, blockParams, depths);
          } else if (!programWrapper) {
            programWrapper = this.programs[i] = wrapProgram(this, i, fn);
          }
          return programWrapper;
        },
        data: function data(value, depth) {
          while (value && depth--) {
            value = value._parent;
          }
          return value;
        },
        mergeIfNeeded: function mergeIfNeeded(param, common) {
          var obj = param || common;
          if (param && common && param !== common) {
            obj = Utils.extend({}, common, param);
          }
          return obj;
        },
        // An empty object to use as replacement for null-contexts
        nullContext: Object.seal({}),
        noop: env.VM.noop,
        compilerInfo: templateSpec.compiler
      };
      function ret(context) {
        var options = arguments.length <= 1 || arguments[1] === void 0 ? {} : arguments[1];
        var data = options.data;
        ret._setup(options);
        if (!options.partial && templateSpec.useData) {
          data = initData(context, data);
        }
        var depths = void 0, blockParams = templateSpec.useBlockParams ? [] : void 0;
        if (templateSpec.useDepths) {
          if (options.depths) {
            depths = context != options.depths[0] ? [context].concat(options.depths) : options.depths;
          } else {
            depths = [context];
          }
        }
        function main2(context2) {
          return "" + templateSpec.main(container, context2, container.helpers, container.partials, data, blockParams, depths);
        }
        main2 = executeDecorators(templateSpec.main, main2, container, options.depths || [], data, blockParams);
        return main2(context, options);
      }
      ret.isTop = true;
      ret._setup = function(options) {
        if (!options.partial) {
          var mergedHelpers = {};
          addHelpers(mergedHelpers, env.helpers, container);
          addHelpers(mergedHelpers, options.helpers, container);
          container.helpers = mergedHelpers;
          if (templateSpec.usePartial) {
            container.partials = container.mergeIfNeeded(options.partials, env.partials);
          }
          if (templateSpec.usePartial || templateSpec.useDecorators) {
            container.decorators = Utils.extend({}, env.decorators, options.decorators);
          }
          container.hooks = {};
          container.protoAccessControl = _internalProtoAccess.createProtoAccessControl(options);
          var keepHelperInHelpers = options.allowCallsToHelperMissing || templateWasPrecompiledWithCompilerV7;
          _helpers.moveHelperToHooks(container, "helperMissing", keepHelperInHelpers);
          _helpers.moveHelperToHooks(container, "blockHelperMissing", keepHelperInHelpers);
        } else {
          container.protoAccessControl = options.protoAccessControl;
          container.helpers = options.helpers;
          container.partials = options.partials;
          container.decorators = options.decorators;
          container.hooks = options.hooks;
        }
      };
      ret._child = function(i, data, blockParams, depths) {
        if (templateSpec.useBlockParams && !blockParams) {
          throw new _exception2["default"]("must pass block params");
        }
        if (templateSpec.useDepths && !depths) {
          throw new _exception2["default"]("must pass parent depths");
        }
        return wrapProgram(container, i, templateSpec[i], data, 0, blockParams, depths);
      };
      return ret;
    }
    function wrapProgram(container, i, fn, data, declaredBlockParams, blockParams, depths) {
      function prog(context) {
        var options = arguments.length <= 1 || arguments[1] === void 0 ? {} : arguments[1];
        var currentDepths = depths;
        if (depths && context != depths[0] && !(context === container.nullContext && depths[0] === null)) {
          currentDepths = [context].concat(depths);
        }
        return fn(container, context, container.helpers, container.partials, options.data || data, blockParams && [options.blockParams].concat(blockParams), currentDepths);
      }
      prog = executeDecorators(fn, prog, container, depths, data, blockParams);
      prog.program = i;
      prog.depth = depths ? depths.length : 0;
      prog.blockParams = declaredBlockParams || 0;
      return prog;
    }
    function resolvePartial(partial, context, options) {
      if (!partial) {
        if (options.name === "@partial-block") {
          partial = lookupOwnProperty(options.data, "partial-block");
        } else {
          partial = lookupOwnProperty(options.partials, options.name);
        }
      } else if (typeof partial !== "function" && !options.name) {
        options.name = partial;
        partial = lookupOwnProperty(options.partials, partial);
      }
      return partial;
    }
    function invokePartial(partial, context, options) {
      var currentPartialBlock = lookupOwnProperty(options.data, "partial-block");
      options.partial = true;
      if (options.ids) {
        options.data.contextPath = options.ids[0] || options.data.contextPath;
      }
      var partialBlock = void 0;
      if (options.fn && options.fn !== noop) {
        (function() {
          options.data = _base.createFrame(options.data);
          var fn = options.fn;
          partialBlock = options.data["partial-block"] = function partialBlockWrapper(context2) {
            var options2 = arguments.length <= 1 || arguments[1] === void 0 ? {} : arguments[1];
            options2.data = _base.createFrame(options2.data);
            options2.data["partial-block"] = currentPartialBlock;
            return fn(context2, options2);
          };
          if (fn.partials) {
            options.partials = Utils.extend({}, options.partials, fn.partials);
          }
        })();
      }
      if (partial === void 0 && partialBlock) {
        partial = partialBlock;
      }
      if (partial === void 0) {
        throw new _exception2["default"]("The partial " + options.name + " could not be found");
      } else if (partial instanceof Function) {
        return partial(context, options);
      }
    }
    function noop() {
      return "";
    }
    function lookupOwnProperty(obj, name) {
      if (obj && Object.prototype.hasOwnProperty.call(obj, name)) {
        return obj[name];
      }
    }
    function initData(context, data) {
      if (!data || !("root" in data)) {
        data = data ? _base.createFrame(data) : {};
        data.root = context;
      }
      return data;
    }
    function executeDecorators(fn, prog, container, depths, data, blockParams) {
      if (fn.decorator) {
        var props = {};
        prog = fn.decorator(prog, props, container, depths && depths[0], data, blockParams, depths);
        Utils.extend(prog, props);
      }
      return prog;
    }
    function addHelpers(mergedHelpers, helpers, container) {
      if (!helpers) return;
      Object.keys(helpers).forEach(function(helperName) {
        var helper = helpers[helperName];
        mergedHelpers[helperName] = passLookupPropertyOption(helper, container);
      });
    }
    function passLookupPropertyOption(helper, container) {
      var lookupProperty = container.lookupProperty;
      return _internalWrapHelper.wrapHelper(helper, function(options) {
        options.lookupProperty = lookupProperty;
        return options;
      });
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/no-conflict.js
var require_no_conflict = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/no-conflict.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    exports["default"] = function(Handlebars2) {
      (function() {
        if (typeof globalThis === "object") return;
        Object.prototype.__defineGetter__("__magic__", function() {
          return this;
        });
        __magic__.globalThis = __magic__;
        delete Object.prototype.__magic__;
      })();
      var $Handlebars = globalThis.Handlebars;
      Handlebars2.noConflict = function() {
        if (globalThis.Handlebars === Handlebars2) {
          globalThis.Handlebars = $Handlebars;
        }
        return Handlebars2;
      };
    };
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars.runtime.js
var require_handlebars_runtime = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars.runtime.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    function _interopRequireWildcard(obj) {
      if (obj && obj.__esModule) {
        return obj;
      } else {
        var newObj = {};
        if (obj != null) {
          for (var key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) newObj[key] = obj[key];
          }
        }
        newObj["default"] = obj;
        return newObj;
      }
    }
    var _handlebarsBase = require_base();
    var base = _interopRequireWildcard(_handlebarsBase);
    var _handlebarsSafeString = require_safe_string();
    var _handlebarsSafeString2 = _interopRequireDefault(_handlebarsSafeString);
    var _handlebarsException = require_exception();
    var _handlebarsException2 = _interopRequireDefault(_handlebarsException);
    var _handlebarsUtils = require_utils();
    var Utils = _interopRequireWildcard(_handlebarsUtils);
    var _handlebarsRuntime = require_runtime();
    var runtime = _interopRequireWildcard(_handlebarsRuntime);
    var _handlebarsNoConflict = require_no_conflict();
    var _handlebarsNoConflict2 = _interopRequireDefault(_handlebarsNoConflict);
    function create() {
      var hb = new base.HandlebarsEnvironment();
      Utils.extend(hb, base);
      hb.SafeString = _handlebarsSafeString2["default"];
      hb.Exception = _handlebarsException2["default"];
      hb.Utils = Utils;
      hb.escapeExpression = Utils.escapeExpression;
      hb.VM = runtime;
      hb.template = function(spec) {
        return runtime.template(spec, hb);
      };
      return hb;
    }
    var inst = create();
    inst.create = create;
    _handlebarsNoConflict2["default"](inst);
    inst["default"] = inst;
    exports["default"] = inst;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/ast.js
var require_ast = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/ast.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    var AST = {
      // Public API used to evaluate derived attributes regarding AST nodes
      helpers: {
        // a mustache is definitely a helper if:
        // * it is an eligible helper, and
        // * it has at least one parameter or hash segment
        helperExpression: function helperExpression(node) {
          return node.type === "SubExpression" || (node.type === "MustacheStatement" || node.type === "BlockStatement") && !!(node.params && node.params.length || node.hash);
        },
        scopedId: function scopedId(path3) {
          return /^\.|this\b/.test(path3.original);
        },
        // an ID is simple if it only has one part, and that part is not
        // `..` or `this`.
        simpleId: function simpleId(path3) {
          return path3.parts.length === 1 && !AST.helpers.scopedId(path3) && !path3.depth;
        }
      }
    };
    exports["default"] = AST;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/parser.js
var require_parser = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/parser.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    var handlebars = (function() {
      var parser = {
        trace: function trace() {
        },
        yy: {},
        symbols_: { "error": 2, "root": 3, "program": 4, "EOF": 5, "program_repetition0": 6, "statement": 7, "mustache": 8, "block": 9, "rawBlock": 10, "partial": 11, "partialBlock": 12, "content": 13, "COMMENT": 14, "CONTENT": 15, "openRawBlock": 16, "rawBlock_repetition0": 17, "END_RAW_BLOCK": 18, "OPEN_RAW_BLOCK": 19, "helperName": 20, "openRawBlock_repetition0": 21, "openRawBlock_option0": 22, "CLOSE_RAW_BLOCK": 23, "openBlock": 24, "block_option0": 25, "closeBlock": 26, "openInverse": 27, "block_option1": 28, "OPEN_BLOCK": 29, "openBlock_repetition0": 30, "openBlock_option0": 31, "openBlock_option1": 32, "CLOSE": 33, "OPEN_INVERSE": 34, "openInverse_repetition0": 35, "openInverse_option0": 36, "openInverse_option1": 37, "openInverseChain": 38, "OPEN_INVERSE_CHAIN": 39, "openInverseChain_repetition0": 40, "openInverseChain_option0": 41, "openInverseChain_option1": 42, "inverseAndProgram": 43, "INVERSE": 44, "inverseChain": 45, "inverseChain_option0": 46, "OPEN_ENDBLOCK": 47, "OPEN": 48, "mustache_repetition0": 49, "mustache_option0": 50, "OPEN_UNESCAPED": 51, "mustache_repetition1": 52, "mustache_option1": 53, "CLOSE_UNESCAPED": 54, "OPEN_PARTIAL": 55, "partialName": 56, "partial_repetition0": 57, "partial_option0": 58, "openPartialBlock": 59, "OPEN_PARTIAL_BLOCK": 60, "openPartialBlock_repetition0": 61, "openPartialBlock_option0": 62, "param": 63, "sexpr": 64, "OPEN_SEXPR": 65, "sexpr_repetition0": 66, "sexpr_option0": 67, "CLOSE_SEXPR": 68, "hash": 69, "hash_repetition_plus0": 70, "hashSegment": 71, "ID": 72, "EQUALS": 73, "blockParams": 74, "OPEN_BLOCK_PARAMS": 75, "blockParams_repetition_plus0": 76, "CLOSE_BLOCK_PARAMS": 77, "path": 78, "dataName": 79, "STRING": 80, "NUMBER": 81, "BOOLEAN": 82, "UNDEFINED": 83, "NULL": 84, "DATA": 85, "pathSegments": 86, "SEP": 87, "$accept": 0, "$end": 1 },
        terminals_: { 2: "error", 5: "EOF", 14: "COMMENT", 15: "CONTENT", 18: "END_RAW_BLOCK", 19: "OPEN_RAW_BLOCK", 23: "CLOSE_RAW_BLOCK", 29: "OPEN_BLOCK", 33: "CLOSE", 34: "OPEN_INVERSE", 39: "OPEN_INVERSE_CHAIN", 44: "INVERSE", 47: "OPEN_ENDBLOCK", 48: "OPEN", 51: "OPEN_UNESCAPED", 54: "CLOSE_UNESCAPED", 55: "OPEN_PARTIAL", 60: "OPEN_PARTIAL_BLOCK", 65: "OPEN_SEXPR", 68: "CLOSE_SEXPR", 72: "ID", 73: "EQUALS", 75: "OPEN_BLOCK_PARAMS", 77: "CLOSE_BLOCK_PARAMS", 80: "STRING", 81: "NUMBER", 82: "BOOLEAN", 83: "UNDEFINED", 84: "NULL", 85: "DATA", 87: "SEP" },
        productions_: [0, [3, 2], [4, 1], [7, 1], [7, 1], [7, 1], [7, 1], [7, 1], [7, 1], [7, 1], [13, 1], [10, 3], [16, 5], [9, 4], [9, 4], [24, 6], [27, 6], [38, 6], [43, 2], [45, 3], [45, 1], [26, 3], [8, 5], [8, 5], [11, 5], [12, 3], [59, 5], [63, 1], [63, 1], [64, 5], [69, 1], [71, 3], [74, 3], [20, 1], [20, 1], [20, 1], [20, 1], [20, 1], [20, 1], [20, 1], [56, 1], [56, 1], [79, 2], [78, 1], [86, 3], [86, 1], [6, 0], [6, 2], [17, 0], [17, 2], [21, 0], [21, 2], [22, 0], [22, 1], [25, 0], [25, 1], [28, 0], [28, 1], [30, 0], [30, 2], [31, 0], [31, 1], [32, 0], [32, 1], [35, 0], [35, 2], [36, 0], [36, 1], [37, 0], [37, 1], [40, 0], [40, 2], [41, 0], [41, 1], [42, 0], [42, 1], [46, 0], [46, 1], [49, 0], [49, 2], [50, 0], [50, 1], [52, 0], [52, 2], [53, 0], [53, 1], [57, 0], [57, 2], [58, 0], [58, 1], [61, 0], [61, 2], [62, 0], [62, 1], [66, 0], [66, 2], [67, 0], [67, 1], [70, 1], [70, 2], [76, 1], [76, 2]],
        performAction: function anonymous(yytext, yyleng, yylineno, yy, yystate, $$, _$) {
          var $0 = $$.length - 1;
          switch (yystate) {
            case 1:
              return $$[$0 - 1];
              break;
            case 2:
              this.$ = yy.prepareProgram($$[$0]);
              break;
            case 3:
              this.$ = $$[$0];
              break;
            case 4:
              this.$ = $$[$0];
              break;
            case 5:
              this.$ = $$[$0];
              break;
            case 6:
              this.$ = $$[$0];
              break;
            case 7:
              this.$ = $$[$0];
              break;
            case 8:
              this.$ = $$[$0];
              break;
            case 9:
              this.$ = {
                type: "CommentStatement",
                value: yy.stripComment($$[$0]),
                strip: yy.stripFlags($$[$0], $$[$0]),
                loc: yy.locInfo(this._$)
              };
              break;
            case 10:
              this.$ = {
                type: "ContentStatement",
                original: $$[$0],
                value: $$[$0],
                loc: yy.locInfo(this._$)
              };
              break;
            case 11:
              this.$ = yy.prepareRawBlock($$[$0 - 2], $$[$0 - 1], $$[$0], this._$);
              break;
            case 12:
              this.$ = { path: $$[$0 - 3], params: $$[$0 - 2], hash: $$[$0 - 1] };
              break;
            case 13:
              this.$ = yy.prepareBlock($$[$0 - 3], $$[$0 - 2], $$[$0 - 1], $$[$0], false, this._$);
              break;
            case 14:
              this.$ = yy.prepareBlock($$[$0 - 3], $$[$0 - 2], $$[$0 - 1], $$[$0], true, this._$);
              break;
            case 15:
              this.$ = { open: $$[$0 - 5], path: $$[$0 - 4], params: $$[$0 - 3], hash: $$[$0 - 2], blockParams: $$[$0 - 1], strip: yy.stripFlags($$[$0 - 5], $$[$0]) };
              break;
            case 16:
              this.$ = { path: $$[$0 - 4], params: $$[$0 - 3], hash: $$[$0 - 2], blockParams: $$[$0 - 1], strip: yy.stripFlags($$[$0 - 5], $$[$0]) };
              break;
            case 17:
              this.$ = { path: $$[$0 - 4], params: $$[$0 - 3], hash: $$[$0 - 2], blockParams: $$[$0 - 1], strip: yy.stripFlags($$[$0 - 5], $$[$0]) };
              break;
            case 18:
              this.$ = { strip: yy.stripFlags($$[$0 - 1], $$[$0 - 1]), program: $$[$0] };
              break;
            case 19:
              var inverse = yy.prepareBlock($$[$0 - 2], $$[$0 - 1], $$[$0], $$[$0], false, this._$), program = yy.prepareProgram([inverse], $$[$0 - 1].loc);
              program.chained = true;
              this.$ = { strip: $$[$0 - 2].strip, program, chain: true };
              break;
            case 20:
              this.$ = $$[$0];
              break;
            case 21:
              this.$ = { path: $$[$0 - 1], strip: yy.stripFlags($$[$0 - 2], $$[$0]) };
              break;
            case 22:
              this.$ = yy.prepareMustache($$[$0 - 3], $$[$0 - 2], $$[$0 - 1], $$[$0 - 4], yy.stripFlags($$[$0 - 4], $$[$0]), this._$);
              break;
            case 23:
              this.$ = yy.prepareMustache($$[$0 - 3], $$[$0 - 2], $$[$0 - 1], $$[$0 - 4], yy.stripFlags($$[$0 - 4], $$[$0]), this._$);
              break;
            case 24:
              this.$ = {
                type: "PartialStatement",
                name: $$[$0 - 3],
                params: $$[$0 - 2],
                hash: $$[$0 - 1],
                indent: "",
                strip: yy.stripFlags($$[$0 - 4], $$[$0]),
                loc: yy.locInfo(this._$)
              };
              break;
            case 25:
              this.$ = yy.preparePartialBlock($$[$0 - 2], $$[$0 - 1], $$[$0], this._$);
              break;
            case 26:
              this.$ = { path: $$[$0 - 3], params: $$[$0 - 2], hash: $$[$0 - 1], strip: yy.stripFlags($$[$0 - 4], $$[$0]) };
              break;
            case 27:
              this.$ = $$[$0];
              break;
            case 28:
              this.$ = $$[$0];
              break;
            case 29:
              this.$ = {
                type: "SubExpression",
                path: $$[$0 - 3],
                params: $$[$0 - 2],
                hash: $$[$0 - 1],
                loc: yy.locInfo(this._$)
              };
              break;
            case 30:
              this.$ = { type: "Hash", pairs: $$[$0], loc: yy.locInfo(this._$) };
              break;
            case 31:
              this.$ = { type: "HashPair", key: yy.id($$[$0 - 2]), value: $$[$0], loc: yy.locInfo(this._$) };
              break;
            case 32:
              this.$ = yy.id($$[$0 - 1]);
              break;
            case 33:
              this.$ = $$[$0];
              break;
            case 34:
              this.$ = $$[$0];
              break;
            case 35:
              this.$ = { type: "StringLiteral", value: $$[$0], original: $$[$0], loc: yy.locInfo(this._$) };
              break;
            case 36:
              this.$ = { type: "NumberLiteral", value: Number($$[$0]), original: Number($$[$0]), loc: yy.locInfo(this._$) };
              break;
            case 37:
              this.$ = { type: "BooleanLiteral", value: $$[$0] === "true", original: $$[$0] === "true", loc: yy.locInfo(this._$) };
              break;
            case 38:
              this.$ = { type: "UndefinedLiteral", original: void 0, value: void 0, loc: yy.locInfo(this._$) };
              break;
            case 39:
              this.$ = { type: "NullLiteral", original: null, value: null, loc: yy.locInfo(this._$) };
              break;
            case 40:
              this.$ = $$[$0];
              break;
            case 41:
              this.$ = $$[$0];
              break;
            case 42:
              this.$ = yy.preparePath(true, $$[$0], this._$);
              break;
            case 43:
              this.$ = yy.preparePath(false, $$[$0], this._$);
              break;
            case 44:
              $$[$0 - 2].push({ part: yy.id($$[$0]), original: $$[$0], separator: $$[$0 - 1] });
              this.$ = $$[$0 - 2];
              break;
            case 45:
              this.$ = [{ part: yy.id($$[$0]), original: $$[$0] }];
              break;
            case 46:
              this.$ = [];
              break;
            case 47:
              $$[$0 - 1].push($$[$0]);
              break;
            case 48:
              this.$ = [];
              break;
            case 49:
              $$[$0 - 1].push($$[$0]);
              break;
            case 50:
              this.$ = [];
              break;
            case 51:
              $$[$0 - 1].push($$[$0]);
              break;
            case 58:
              this.$ = [];
              break;
            case 59:
              $$[$0 - 1].push($$[$0]);
              break;
            case 64:
              this.$ = [];
              break;
            case 65:
              $$[$0 - 1].push($$[$0]);
              break;
            case 70:
              this.$ = [];
              break;
            case 71:
              $$[$0 - 1].push($$[$0]);
              break;
            case 78:
              this.$ = [];
              break;
            case 79:
              $$[$0 - 1].push($$[$0]);
              break;
            case 82:
              this.$ = [];
              break;
            case 83:
              $$[$0 - 1].push($$[$0]);
              break;
            case 86:
              this.$ = [];
              break;
            case 87:
              $$[$0 - 1].push($$[$0]);
              break;
            case 90:
              this.$ = [];
              break;
            case 91:
              $$[$0 - 1].push($$[$0]);
              break;
            case 94:
              this.$ = [];
              break;
            case 95:
              $$[$0 - 1].push($$[$0]);
              break;
            case 98:
              this.$ = [$$[$0]];
              break;
            case 99:
              $$[$0 - 1].push($$[$0]);
              break;
            case 100:
              this.$ = [$$[$0]];
              break;
            case 101:
              $$[$0 - 1].push($$[$0]);
              break;
          }
        },
        table: [{ 3: 1, 4: 2, 5: [2, 46], 6: 3, 14: [2, 46], 15: [2, 46], 19: [2, 46], 29: [2, 46], 34: [2, 46], 48: [2, 46], 51: [2, 46], 55: [2, 46], 60: [2, 46] }, { 1: [3] }, { 5: [1, 4] }, { 5: [2, 2], 7: 5, 8: 6, 9: 7, 10: 8, 11: 9, 12: 10, 13: 11, 14: [1, 12], 15: [1, 20], 16: 17, 19: [1, 23], 24: 15, 27: 16, 29: [1, 21], 34: [1, 22], 39: [2, 2], 44: [2, 2], 47: [2, 2], 48: [1, 13], 51: [1, 14], 55: [1, 18], 59: 19, 60: [1, 24] }, { 1: [2, 1] }, { 5: [2, 47], 14: [2, 47], 15: [2, 47], 19: [2, 47], 29: [2, 47], 34: [2, 47], 39: [2, 47], 44: [2, 47], 47: [2, 47], 48: [2, 47], 51: [2, 47], 55: [2, 47], 60: [2, 47] }, { 5: [2, 3], 14: [2, 3], 15: [2, 3], 19: [2, 3], 29: [2, 3], 34: [2, 3], 39: [2, 3], 44: [2, 3], 47: [2, 3], 48: [2, 3], 51: [2, 3], 55: [2, 3], 60: [2, 3] }, { 5: [2, 4], 14: [2, 4], 15: [2, 4], 19: [2, 4], 29: [2, 4], 34: [2, 4], 39: [2, 4], 44: [2, 4], 47: [2, 4], 48: [2, 4], 51: [2, 4], 55: [2, 4], 60: [2, 4] }, { 5: [2, 5], 14: [2, 5], 15: [2, 5], 19: [2, 5], 29: [2, 5], 34: [2, 5], 39: [2, 5], 44: [2, 5], 47: [2, 5], 48: [2, 5], 51: [2, 5], 55: [2, 5], 60: [2, 5] }, { 5: [2, 6], 14: [2, 6], 15: [2, 6], 19: [2, 6], 29: [2, 6], 34: [2, 6], 39: [2, 6], 44: [2, 6], 47: [2, 6], 48: [2, 6], 51: [2, 6], 55: [2, 6], 60: [2, 6] }, { 5: [2, 7], 14: [2, 7], 15: [2, 7], 19: [2, 7], 29: [2, 7], 34: [2, 7], 39: [2, 7], 44: [2, 7], 47: [2, 7], 48: [2, 7], 51: [2, 7], 55: [2, 7], 60: [2, 7] }, { 5: [2, 8], 14: [2, 8], 15: [2, 8], 19: [2, 8], 29: [2, 8], 34: [2, 8], 39: [2, 8], 44: [2, 8], 47: [2, 8], 48: [2, 8], 51: [2, 8], 55: [2, 8], 60: [2, 8] }, { 5: [2, 9], 14: [2, 9], 15: [2, 9], 19: [2, 9], 29: [2, 9], 34: [2, 9], 39: [2, 9], 44: [2, 9], 47: [2, 9], 48: [2, 9], 51: [2, 9], 55: [2, 9], 60: [2, 9] }, { 20: 25, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 36, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 4: 37, 6: 3, 14: [2, 46], 15: [2, 46], 19: [2, 46], 29: [2, 46], 34: [2, 46], 39: [2, 46], 44: [2, 46], 47: [2, 46], 48: [2, 46], 51: [2, 46], 55: [2, 46], 60: [2, 46] }, { 4: 38, 6: 3, 14: [2, 46], 15: [2, 46], 19: [2, 46], 29: [2, 46], 34: [2, 46], 44: [2, 46], 47: [2, 46], 48: [2, 46], 51: [2, 46], 55: [2, 46], 60: [2, 46] }, { 15: [2, 48], 17: 39, 18: [2, 48] }, { 20: 41, 56: 40, 64: 42, 65: [1, 43], 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 4: 44, 6: 3, 14: [2, 46], 15: [2, 46], 19: [2, 46], 29: [2, 46], 34: [2, 46], 47: [2, 46], 48: [2, 46], 51: [2, 46], 55: [2, 46], 60: [2, 46] }, { 5: [2, 10], 14: [2, 10], 15: [2, 10], 18: [2, 10], 19: [2, 10], 29: [2, 10], 34: [2, 10], 39: [2, 10], 44: [2, 10], 47: [2, 10], 48: [2, 10], 51: [2, 10], 55: [2, 10], 60: [2, 10] }, { 20: 45, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 46, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 47, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 41, 56: 48, 64: 42, 65: [1, 43], 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 33: [2, 78], 49: 49, 65: [2, 78], 72: [2, 78], 80: [2, 78], 81: [2, 78], 82: [2, 78], 83: [2, 78], 84: [2, 78], 85: [2, 78] }, { 23: [2, 33], 33: [2, 33], 54: [2, 33], 65: [2, 33], 68: [2, 33], 72: [2, 33], 75: [2, 33], 80: [2, 33], 81: [2, 33], 82: [2, 33], 83: [2, 33], 84: [2, 33], 85: [2, 33] }, { 23: [2, 34], 33: [2, 34], 54: [2, 34], 65: [2, 34], 68: [2, 34], 72: [2, 34], 75: [2, 34], 80: [2, 34], 81: [2, 34], 82: [2, 34], 83: [2, 34], 84: [2, 34], 85: [2, 34] }, { 23: [2, 35], 33: [2, 35], 54: [2, 35], 65: [2, 35], 68: [2, 35], 72: [2, 35], 75: [2, 35], 80: [2, 35], 81: [2, 35], 82: [2, 35], 83: [2, 35], 84: [2, 35], 85: [2, 35] }, { 23: [2, 36], 33: [2, 36], 54: [2, 36], 65: [2, 36], 68: [2, 36], 72: [2, 36], 75: [2, 36], 80: [2, 36], 81: [2, 36], 82: [2, 36], 83: [2, 36], 84: [2, 36], 85: [2, 36] }, { 23: [2, 37], 33: [2, 37], 54: [2, 37], 65: [2, 37], 68: [2, 37], 72: [2, 37], 75: [2, 37], 80: [2, 37], 81: [2, 37], 82: [2, 37], 83: [2, 37], 84: [2, 37], 85: [2, 37] }, { 23: [2, 38], 33: [2, 38], 54: [2, 38], 65: [2, 38], 68: [2, 38], 72: [2, 38], 75: [2, 38], 80: [2, 38], 81: [2, 38], 82: [2, 38], 83: [2, 38], 84: [2, 38], 85: [2, 38] }, { 23: [2, 39], 33: [2, 39], 54: [2, 39], 65: [2, 39], 68: [2, 39], 72: [2, 39], 75: [2, 39], 80: [2, 39], 81: [2, 39], 82: [2, 39], 83: [2, 39], 84: [2, 39], 85: [2, 39] }, { 23: [2, 43], 33: [2, 43], 54: [2, 43], 65: [2, 43], 68: [2, 43], 72: [2, 43], 75: [2, 43], 80: [2, 43], 81: [2, 43], 82: [2, 43], 83: [2, 43], 84: [2, 43], 85: [2, 43], 87: [1, 50] }, { 72: [1, 35], 86: 51 }, { 23: [2, 45], 33: [2, 45], 54: [2, 45], 65: [2, 45], 68: [2, 45], 72: [2, 45], 75: [2, 45], 80: [2, 45], 81: [2, 45], 82: [2, 45], 83: [2, 45], 84: [2, 45], 85: [2, 45], 87: [2, 45] }, { 52: 52, 54: [2, 82], 65: [2, 82], 72: [2, 82], 80: [2, 82], 81: [2, 82], 82: [2, 82], 83: [2, 82], 84: [2, 82], 85: [2, 82] }, { 25: 53, 38: 55, 39: [1, 57], 43: 56, 44: [1, 58], 45: 54, 47: [2, 54] }, { 28: 59, 43: 60, 44: [1, 58], 47: [2, 56] }, { 13: 62, 15: [1, 20], 18: [1, 61] }, { 33: [2, 86], 57: 63, 65: [2, 86], 72: [2, 86], 80: [2, 86], 81: [2, 86], 82: [2, 86], 83: [2, 86], 84: [2, 86], 85: [2, 86] }, { 33: [2, 40], 65: [2, 40], 72: [2, 40], 80: [2, 40], 81: [2, 40], 82: [2, 40], 83: [2, 40], 84: [2, 40], 85: [2, 40] }, { 33: [2, 41], 65: [2, 41], 72: [2, 41], 80: [2, 41], 81: [2, 41], 82: [2, 41], 83: [2, 41], 84: [2, 41], 85: [2, 41] }, { 20: 64, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 26: 65, 47: [1, 66] }, { 30: 67, 33: [2, 58], 65: [2, 58], 72: [2, 58], 75: [2, 58], 80: [2, 58], 81: [2, 58], 82: [2, 58], 83: [2, 58], 84: [2, 58], 85: [2, 58] }, { 33: [2, 64], 35: 68, 65: [2, 64], 72: [2, 64], 75: [2, 64], 80: [2, 64], 81: [2, 64], 82: [2, 64], 83: [2, 64], 84: [2, 64], 85: [2, 64] }, { 21: 69, 23: [2, 50], 65: [2, 50], 72: [2, 50], 80: [2, 50], 81: [2, 50], 82: [2, 50], 83: [2, 50], 84: [2, 50], 85: [2, 50] }, { 33: [2, 90], 61: 70, 65: [2, 90], 72: [2, 90], 80: [2, 90], 81: [2, 90], 82: [2, 90], 83: [2, 90], 84: [2, 90], 85: [2, 90] }, { 20: 74, 33: [2, 80], 50: 71, 63: 72, 64: 75, 65: [1, 43], 69: 73, 70: 76, 71: 77, 72: [1, 78], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 72: [1, 79] }, { 23: [2, 42], 33: [2, 42], 54: [2, 42], 65: [2, 42], 68: [2, 42], 72: [2, 42], 75: [2, 42], 80: [2, 42], 81: [2, 42], 82: [2, 42], 83: [2, 42], 84: [2, 42], 85: [2, 42], 87: [1, 50] }, { 20: 74, 53: 80, 54: [2, 84], 63: 81, 64: 75, 65: [1, 43], 69: 82, 70: 76, 71: 77, 72: [1, 78], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 26: 83, 47: [1, 66] }, { 47: [2, 55] }, { 4: 84, 6: 3, 14: [2, 46], 15: [2, 46], 19: [2, 46], 29: [2, 46], 34: [2, 46], 39: [2, 46], 44: [2, 46], 47: [2, 46], 48: [2, 46], 51: [2, 46], 55: [2, 46], 60: [2, 46] }, { 47: [2, 20] }, { 20: 85, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 4: 86, 6: 3, 14: [2, 46], 15: [2, 46], 19: [2, 46], 29: [2, 46], 34: [2, 46], 47: [2, 46], 48: [2, 46], 51: [2, 46], 55: [2, 46], 60: [2, 46] }, { 26: 87, 47: [1, 66] }, { 47: [2, 57] }, { 5: [2, 11], 14: [2, 11], 15: [2, 11], 19: [2, 11], 29: [2, 11], 34: [2, 11], 39: [2, 11], 44: [2, 11], 47: [2, 11], 48: [2, 11], 51: [2, 11], 55: [2, 11], 60: [2, 11] }, { 15: [2, 49], 18: [2, 49] }, { 20: 74, 33: [2, 88], 58: 88, 63: 89, 64: 75, 65: [1, 43], 69: 90, 70: 76, 71: 77, 72: [1, 78], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 65: [2, 94], 66: 91, 68: [2, 94], 72: [2, 94], 80: [2, 94], 81: [2, 94], 82: [2, 94], 83: [2, 94], 84: [2, 94], 85: [2, 94] }, { 5: [2, 25], 14: [2, 25], 15: [2, 25], 19: [2, 25], 29: [2, 25], 34: [2, 25], 39: [2, 25], 44: [2, 25], 47: [2, 25], 48: [2, 25], 51: [2, 25], 55: [2, 25], 60: [2, 25] }, { 20: 92, 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 74, 31: 93, 33: [2, 60], 63: 94, 64: 75, 65: [1, 43], 69: 95, 70: 76, 71: 77, 72: [1, 78], 75: [2, 60], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 74, 33: [2, 66], 36: 96, 63: 97, 64: 75, 65: [1, 43], 69: 98, 70: 76, 71: 77, 72: [1, 78], 75: [2, 66], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 74, 22: 99, 23: [2, 52], 63: 100, 64: 75, 65: [1, 43], 69: 101, 70: 76, 71: 77, 72: [1, 78], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 20: 74, 33: [2, 92], 62: 102, 63: 103, 64: 75, 65: [1, 43], 69: 104, 70: 76, 71: 77, 72: [1, 78], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 33: [1, 105] }, { 33: [2, 79], 65: [2, 79], 72: [2, 79], 80: [2, 79], 81: [2, 79], 82: [2, 79], 83: [2, 79], 84: [2, 79], 85: [2, 79] }, { 33: [2, 81] }, { 23: [2, 27], 33: [2, 27], 54: [2, 27], 65: [2, 27], 68: [2, 27], 72: [2, 27], 75: [2, 27], 80: [2, 27], 81: [2, 27], 82: [2, 27], 83: [2, 27], 84: [2, 27], 85: [2, 27] }, { 23: [2, 28], 33: [2, 28], 54: [2, 28], 65: [2, 28], 68: [2, 28], 72: [2, 28], 75: [2, 28], 80: [2, 28], 81: [2, 28], 82: [2, 28], 83: [2, 28], 84: [2, 28], 85: [2, 28] }, { 23: [2, 30], 33: [2, 30], 54: [2, 30], 68: [2, 30], 71: 106, 72: [1, 107], 75: [2, 30] }, { 23: [2, 98], 33: [2, 98], 54: [2, 98], 68: [2, 98], 72: [2, 98], 75: [2, 98] }, { 23: [2, 45], 33: [2, 45], 54: [2, 45], 65: [2, 45], 68: [2, 45], 72: [2, 45], 73: [1, 108], 75: [2, 45], 80: [2, 45], 81: [2, 45], 82: [2, 45], 83: [2, 45], 84: [2, 45], 85: [2, 45], 87: [2, 45] }, { 23: [2, 44], 33: [2, 44], 54: [2, 44], 65: [2, 44], 68: [2, 44], 72: [2, 44], 75: [2, 44], 80: [2, 44], 81: [2, 44], 82: [2, 44], 83: [2, 44], 84: [2, 44], 85: [2, 44], 87: [2, 44] }, { 54: [1, 109] }, { 54: [2, 83], 65: [2, 83], 72: [2, 83], 80: [2, 83], 81: [2, 83], 82: [2, 83], 83: [2, 83], 84: [2, 83], 85: [2, 83] }, { 54: [2, 85] }, { 5: [2, 13], 14: [2, 13], 15: [2, 13], 19: [2, 13], 29: [2, 13], 34: [2, 13], 39: [2, 13], 44: [2, 13], 47: [2, 13], 48: [2, 13], 51: [2, 13], 55: [2, 13], 60: [2, 13] }, { 38: 55, 39: [1, 57], 43: 56, 44: [1, 58], 45: 111, 46: 110, 47: [2, 76] }, { 33: [2, 70], 40: 112, 65: [2, 70], 72: [2, 70], 75: [2, 70], 80: [2, 70], 81: [2, 70], 82: [2, 70], 83: [2, 70], 84: [2, 70], 85: [2, 70] }, { 47: [2, 18] }, { 5: [2, 14], 14: [2, 14], 15: [2, 14], 19: [2, 14], 29: [2, 14], 34: [2, 14], 39: [2, 14], 44: [2, 14], 47: [2, 14], 48: [2, 14], 51: [2, 14], 55: [2, 14], 60: [2, 14] }, { 33: [1, 113] }, { 33: [2, 87], 65: [2, 87], 72: [2, 87], 80: [2, 87], 81: [2, 87], 82: [2, 87], 83: [2, 87], 84: [2, 87], 85: [2, 87] }, { 33: [2, 89] }, { 20: 74, 63: 115, 64: 75, 65: [1, 43], 67: 114, 68: [2, 96], 69: 116, 70: 76, 71: 77, 72: [1, 78], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 33: [1, 117] }, { 32: 118, 33: [2, 62], 74: 119, 75: [1, 120] }, { 33: [2, 59], 65: [2, 59], 72: [2, 59], 75: [2, 59], 80: [2, 59], 81: [2, 59], 82: [2, 59], 83: [2, 59], 84: [2, 59], 85: [2, 59] }, { 33: [2, 61], 75: [2, 61] }, { 33: [2, 68], 37: 121, 74: 122, 75: [1, 120] }, { 33: [2, 65], 65: [2, 65], 72: [2, 65], 75: [2, 65], 80: [2, 65], 81: [2, 65], 82: [2, 65], 83: [2, 65], 84: [2, 65], 85: [2, 65] }, { 33: [2, 67], 75: [2, 67] }, { 23: [1, 123] }, { 23: [2, 51], 65: [2, 51], 72: [2, 51], 80: [2, 51], 81: [2, 51], 82: [2, 51], 83: [2, 51], 84: [2, 51], 85: [2, 51] }, { 23: [2, 53] }, { 33: [1, 124] }, { 33: [2, 91], 65: [2, 91], 72: [2, 91], 80: [2, 91], 81: [2, 91], 82: [2, 91], 83: [2, 91], 84: [2, 91], 85: [2, 91] }, { 33: [2, 93] }, { 5: [2, 22], 14: [2, 22], 15: [2, 22], 19: [2, 22], 29: [2, 22], 34: [2, 22], 39: [2, 22], 44: [2, 22], 47: [2, 22], 48: [2, 22], 51: [2, 22], 55: [2, 22], 60: [2, 22] }, { 23: [2, 99], 33: [2, 99], 54: [2, 99], 68: [2, 99], 72: [2, 99], 75: [2, 99] }, { 73: [1, 108] }, { 20: 74, 63: 125, 64: 75, 65: [1, 43], 72: [1, 35], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 5: [2, 23], 14: [2, 23], 15: [2, 23], 19: [2, 23], 29: [2, 23], 34: [2, 23], 39: [2, 23], 44: [2, 23], 47: [2, 23], 48: [2, 23], 51: [2, 23], 55: [2, 23], 60: [2, 23] }, { 47: [2, 19] }, { 47: [2, 77] }, { 20: 74, 33: [2, 72], 41: 126, 63: 127, 64: 75, 65: [1, 43], 69: 128, 70: 76, 71: 77, 72: [1, 78], 75: [2, 72], 78: 26, 79: 27, 80: [1, 28], 81: [1, 29], 82: [1, 30], 83: [1, 31], 84: [1, 32], 85: [1, 34], 86: 33 }, { 5: [2, 24], 14: [2, 24], 15: [2, 24], 19: [2, 24], 29: [2, 24], 34: [2, 24], 39: [2, 24], 44: [2, 24], 47: [2, 24], 48: [2, 24], 51: [2, 24], 55: [2, 24], 60: [2, 24] }, { 68: [1, 129] }, { 65: [2, 95], 68: [2, 95], 72: [2, 95], 80: [2, 95], 81: [2, 95], 82: [2, 95], 83: [2, 95], 84: [2, 95], 85: [2, 95] }, { 68: [2, 97] }, { 5: [2, 21], 14: [2, 21], 15: [2, 21], 19: [2, 21], 29: [2, 21], 34: [2, 21], 39: [2, 21], 44: [2, 21], 47: [2, 21], 48: [2, 21], 51: [2, 21], 55: [2, 21], 60: [2, 21] }, { 33: [1, 130] }, { 33: [2, 63] }, { 72: [1, 132], 76: 131 }, { 33: [1, 133] }, { 33: [2, 69] }, { 15: [2, 12], 18: [2, 12] }, { 14: [2, 26], 15: [2, 26], 19: [2, 26], 29: [2, 26], 34: [2, 26], 47: [2, 26], 48: [2, 26], 51: [2, 26], 55: [2, 26], 60: [2, 26] }, { 23: [2, 31], 33: [2, 31], 54: [2, 31], 68: [2, 31], 72: [2, 31], 75: [2, 31] }, { 33: [2, 74], 42: 134, 74: 135, 75: [1, 120] }, { 33: [2, 71], 65: [2, 71], 72: [2, 71], 75: [2, 71], 80: [2, 71], 81: [2, 71], 82: [2, 71], 83: [2, 71], 84: [2, 71], 85: [2, 71] }, { 33: [2, 73], 75: [2, 73] }, { 23: [2, 29], 33: [2, 29], 54: [2, 29], 65: [2, 29], 68: [2, 29], 72: [2, 29], 75: [2, 29], 80: [2, 29], 81: [2, 29], 82: [2, 29], 83: [2, 29], 84: [2, 29], 85: [2, 29] }, { 14: [2, 15], 15: [2, 15], 19: [2, 15], 29: [2, 15], 34: [2, 15], 39: [2, 15], 44: [2, 15], 47: [2, 15], 48: [2, 15], 51: [2, 15], 55: [2, 15], 60: [2, 15] }, { 72: [1, 137], 77: [1, 136] }, { 72: [2, 100], 77: [2, 100] }, { 14: [2, 16], 15: [2, 16], 19: [2, 16], 29: [2, 16], 34: [2, 16], 44: [2, 16], 47: [2, 16], 48: [2, 16], 51: [2, 16], 55: [2, 16], 60: [2, 16] }, { 33: [1, 138] }, { 33: [2, 75] }, { 33: [2, 32] }, { 72: [2, 101], 77: [2, 101] }, { 14: [2, 17], 15: [2, 17], 19: [2, 17], 29: [2, 17], 34: [2, 17], 39: [2, 17], 44: [2, 17], 47: [2, 17], 48: [2, 17], 51: [2, 17], 55: [2, 17], 60: [2, 17] }],
        defaultActions: { 4: [2, 1], 54: [2, 55], 56: [2, 20], 60: [2, 57], 73: [2, 81], 82: [2, 85], 86: [2, 18], 90: [2, 89], 101: [2, 53], 104: [2, 93], 110: [2, 19], 111: [2, 77], 116: [2, 97], 119: [2, 63], 122: [2, 69], 135: [2, 75], 136: [2, 32] },
        parseError: function parseError(str, hash) {
          throw new Error(str);
        },
        parse: function parse(input) {
          var self = this, stack = [0], vstack = [null], lstack = [], table = this.table, yytext = "", yylineno = 0, yyleng = 0, recovering = 0, TERROR = 2, EOF = 1;
          this.lexer.setInput(input);
          this.lexer.yy = this.yy;
          this.yy.lexer = this.lexer;
          this.yy.parser = this;
          if (typeof this.lexer.yylloc == "undefined") this.lexer.yylloc = {};
          var yyloc = this.lexer.yylloc;
          lstack.push(yyloc);
          var ranges = this.lexer.options && this.lexer.options.ranges;
          if (typeof this.yy.parseError === "function") this.parseError = this.yy.parseError;
          function popStack(n) {
            stack.length = stack.length - 2 * n;
            vstack.length = vstack.length - n;
            lstack.length = lstack.length - n;
          }
          function lex() {
            var token;
            token = self.lexer.lex() || 1;
            if (typeof token !== "number") {
              token = self.symbols_[token] || token;
            }
            return token;
          }
          var symbol, preErrorSymbol, state, action, a, r, yyval = {}, p, len, newState, expected;
          while (true) {
            state = stack[stack.length - 1];
            if (this.defaultActions[state]) {
              action = this.defaultActions[state];
            } else {
              if (symbol === null || typeof symbol == "undefined") {
                symbol = lex();
              }
              action = table[state] && table[state][symbol];
            }
            if (typeof action === "undefined" || !action.length || !action[0]) {
              var errStr = "";
              if (!recovering) {
                expected = [];
                for (p in table[state]) if (this.terminals_[p] && p > 2) {
                  expected.push("'" + this.terminals_[p] + "'");
                }
                if (this.lexer.showPosition) {
                  errStr = "Parse error on line " + (yylineno + 1) + ":\n" + this.lexer.showPosition() + "\nExpecting " + expected.join(", ") + ", got '" + (this.terminals_[symbol] || symbol) + "'";
                } else {
                  errStr = "Parse error on line " + (yylineno + 1) + ": Unexpected " + (symbol == 1 ? "end of input" : "'" + (this.terminals_[symbol] || symbol) + "'");
                }
                this.parseError(errStr, { text: this.lexer.match, token: this.terminals_[symbol] || symbol, line: this.lexer.yylineno, loc: yyloc, expected });
              }
            }
            if (action[0] instanceof Array && action.length > 1) {
              throw new Error("Parse Error: multiple actions possible at state: " + state + ", token: " + symbol);
            }
            switch (action[0]) {
              case 1:
                stack.push(symbol);
                vstack.push(this.lexer.yytext);
                lstack.push(this.lexer.yylloc);
                stack.push(action[1]);
                symbol = null;
                if (!preErrorSymbol) {
                  yyleng = this.lexer.yyleng;
                  yytext = this.lexer.yytext;
                  yylineno = this.lexer.yylineno;
                  yyloc = this.lexer.yylloc;
                  if (recovering > 0) recovering--;
                } else {
                  symbol = preErrorSymbol;
                  preErrorSymbol = null;
                }
                break;
              case 2:
                len = this.productions_[action[1]][1];
                yyval.$ = vstack[vstack.length - len];
                yyval._$ = { first_line: lstack[lstack.length - (len || 1)].first_line, last_line: lstack[lstack.length - 1].last_line, first_column: lstack[lstack.length - (len || 1)].first_column, last_column: lstack[lstack.length - 1].last_column };
                if (ranges) {
                  yyval._$.range = [lstack[lstack.length - (len || 1)].range[0], lstack[lstack.length - 1].range[1]];
                }
                r = this.performAction.call(yyval, yytext, yyleng, yylineno, this.yy, action[1], vstack, lstack);
                if (typeof r !== "undefined") {
                  return r;
                }
                if (len) {
                  stack = stack.slice(0, -1 * len * 2);
                  vstack = vstack.slice(0, -1 * len);
                  lstack = lstack.slice(0, -1 * len);
                }
                stack.push(this.productions_[action[1]][0]);
                vstack.push(yyval.$);
                lstack.push(yyval._$);
                newState = table[stack[stack.length - 2]][stack[stack.length - 1]];
                stack.push(newState);
                break;
              case 3:
                return true;
            }
          }
          return true;
        }
      };
      var lexer = (function() {
        var lexer2 = {
          EOF: 1,
          parseError: function parseError(str, hash) {
            if (this.yy.parser) {
              this.yy.parser.parseError(str, hash);
            } else {
              throw new Error(str);
            }
          },
          setInput: function setInput(input) {
            this._input = input;
            this._more = this._less = this.done = false;
            this.yylineno = this.yyleng = 0;
            this.yytext = this.matched = this.match = "";
            this.conditionStack = ["INITIAL"];
            this.yylloc = { first_line: 1, first_column: 0, last_line: 1, last_column: 0 };
            if (this.options.ranges) this.yylloc.range = [0, 0];
            this.offset = 0;
            return this;
          },
          input: function input() {
            var ch = this._input[0];
            this.yytext += ch;
            this.yyleng++;
            this.offset++;
            this.match += ch;
            this.matched += ch;
            var lines = ch.match(/(?:\r\n?|\n).*/g);
            if (lines) {
              this.yylineno++;
              this.yylloc.last_line++;
            } else {
              this.yylloc.last_column++;
            }
            if (this.options.ranges) this.yylloc.range[1]++;
            this._input = this._input.slice(1);
            return ch;
          },
          unput: function unput(ch) {
            var len = ch.length;
            var lines = ch.split(/(?:\r\n?|\n)/g);
            this._input = ch + this._input;
            this.yytext = this.yytext.substr(0, this.yytext.length - len - 1);
            this.offset -= len;
            var oldLines = this.match.split(/(?:\r\n?|\n)/g);
            this.match = this.match.substr(0, this.match.length - 1);
            this.matched = this.matched.substr(0, this.matched.length - 1);
            if (lines.length - 1) this.yylineno -= lines.length - 1;
            var r = this.yylloc.range;
            this.yylloc = {
              first_line: this.yylloc.first_line,
              last_line: this.yylineno + 1,
              first_column: this.yylloc.first_column,
              last_column: lines ? (lines.length === oldLines.length ? this.yylloc.first_column : 0) + oldLines[oldLines.length - lines.length].length - lines[0].length : this.yylloc.first_column - len
            };
            if (this.options.ranges) {
              this.yylloc.range = [r[0], r[0] + this.yyleng - len];
            }
            return this;
          },
          more: function more() {
            this._more = true;
            return this;
          },
          less: function less(n) {
            this.unput(this.match.slice(n));
          },
          pastInput: function pastInput() {
            var past = this.matched.substr(0, this.matched.length - this.match.length);
            return (past.length > 20 ? "..." : "") + past.substr(-20).replace(/\n/g, "");
          },
          upcomingInput: function upcomingInput() {
            var next = this.match;
            if (next.length < 20) {
              next += this._input.substr(0, 20 - next.length);
            }
            return (next.substr(0, 20) + (next.length > 20 ? "..." : "")).replace(/\n/g, "");
          },
          showPosition: function showPosition() {
            var pre = this.pastInput();
            var c = new Array(pre.length + 1).join("-");
            return pre + this.upcomingInput() + "\n" + c + "^";
          },
          next: function next() {
            if (this.done) {
              return this.EOF;
            }
            if (!this._input) this.done = true;
            var token, match, tempMatch, index, col, lines;
            if (!this._more) {
              this.yytext = "";
              this.match = "";
            }
            var rules = this._currentRules();
            for (var i = 0; i < rules.length; i++) {
              tempMatch = this._input.match(this.rules[rules[i]]);
              if (tempMatch && (!match || tempMatch[0].length > match[0].length)) {
                match = tempMatch;
                index = i;
                if (!this.options.flex) break;
              }
            }
            if (match) {
              lines = match[0].match(/(?:\r\n?|\n).*/g);
              if (lines) this.yylineno += lines.length;
              this.yylloc = {
                first_line: this.yylloc.last_line,
                last_line: this.yylineno + 1,
                first_column: this.yylloc.last_column,
                last_column: lines ? lines[lines.length - 1].length - lines[lines.length - 1].match(/\r?\n?/)[0].length : this.yylloc.last_column + match[0].length
              };
              this.yytext += match[0];
              this.match += match[0];
              this.matches = match;
              this.yyleng = this.yytext.length;
              if (this.options.ranges) {
                this.yylloc.range = [this.offset, this.offset += this.yyleng];
              }
              this._more = false;
              this._input = this._input.slice(match[0].length);
              this.matched += match[0];
              token = this.performAction.call(this, this.yy, this, rules[index], this.conditionStack[this.conditionStack.length - 1]);
              if (this.done && this._input) this.done = false;
              if (token) return token;
              else return;
            }
            if (this._input === "") {
              return this.EOF;
            } else {
              return this.parseError("Lexical error on line " + (this.yylineno + 1) + ". Unrecognized text.\n" + this.showPosition(), { text: "", token: null, line: this.yylineno });
            }
          },
          lex: function lex() {
            var r = this.next();
            if (typeof r !== "undefined") {
              return r;
            } else {
              return this.lex();
            }
          },
          begin: function begin(condition) {
            this.conditionStack.push(condition);
          },
          popState: function popState() {
            return this.conditionStack.pop();
          },
          _currentRules: function _currentRules() {
            return this.conditions[this.conditionStack[this.conditionStack.length - 1]].rules;
          },
          topState: function topState() {
            return this.conditionStack[this.conditionStack.length - 2];
          },
          pushState: function begin(condition) {
            this.begin(condition);
          }
        };
        lexer2.options = {};
        lexer2.performAction = function anonymous(yy, yy_, $avoiding_name_collisions, YY_START) {
          function strip(start, end) {
            return yy_.yytext = yy_.yytext.substring(start, yy_.yyleng - end + start);
          }
          var YYSTATE = YY_START;
          switch ($avoiding_name_collisions) {
            case 0:
              if (yy_.yytext.slice(-2) === "\\\\") {
                strip(0, 1);
                this.begin("mu");
              } else if (yy_.yytext.slice(-1) === "\\") {
                strip(0, 1);
                this.begin("emu");
              } else {
                this.begin("mu");
              }
              if (yy_.yytext) return 15;
              break;
            case 1:
              return 15;
              break;
            case 2:
              this.popState();
              return 15;
              break;
            case 3:
              this.begin("raw");
              return 15;
              break;
            case 4:
              this.popState();
              if (this.conditionStack[this.conditionStack.length - 1] === "raw") {
                return 15;
              } else {
                strip(5, 9);
                return "END_RAW_BLOCK";
              }
              break;
            case 5:
              return 15;
              break;
            case 6:
              this.popState();
              return 14;
              break;
            case 7:
              return 65;
              break;
            case 8:
              return 68;
              break;
            case 9:
              return 19;
              break;
            case 10:
              this.popState();
              this.begin("raw");
              return 23;
              break;
            case 11:
              return 55;
              break;
            case 12:
              return 60;
              break;
            case 13:
              return 29;
              break;
            case 14:
              return 47;
              break;
            case 15:
              this.popState();
              return 44;
              break;
            case 16:
              this.popState();
              return 44;
              break;
            case 17:
              return 34;
              break;
            case 18:
              return 39;
              break;
            case 19:
              return 51;
              break;
            case 20:
              return 48;
              break;
            case 21:
              this.unput(yy_.yytext);
              this.popState();
              this.begin("com");
              break;
            case 22:
              this.popState();
              return 14;
              break;
            case 23:
              return 48;
              break;
            case 24:
              return 73;
              break;
            case 25:
              return 72;
              break;
            case 26:
              return 72;
              break;
            case 27:
              return 87;
              break;
            case 28:
              break;
            case 29:
              this.popState();
              return 54;
              break;
            case 30:
              this.popState();
              return 33;
              break;
            case 31:
              yy_.yytext = strip(1, 2).replace(/\\"/g, '"');
              return 80;
              break;
            case 32:
              yy_.yytext = strip(1, 2).replace(/\\'/g, "'");
              return 80;
              break;
            case 33:
              return 85;
              break;
            case 34:
              return 82;
              break;
            case 35:
              return 82;
              break;
            case 36:
              return 83;
              break;
            case 37:
              return 84;
              break;
            case 38:
              return 81;
              break;
            case 39:
              return 75;
              break;
            case 40:
              return 77;
              break;
            case 41:
              return 72;
              break;
            case 42:
              yy_.yytext = yy_.yytext.replace(/\\([\\\]])/g, "$1");
              return 72;
              break;
            case 43:
              return "INVALID";
              break;
            case 44:
              return 5;
              break;
          }
        };
        lexer2.rules = [/^(?:[^\x00]*?(?=(\{\{)))/, /^(?:[^\x00]+)/, /^(?:[^\x00]{2,}?(?=(\{\{|\\\{\{|\\\\\{\{|$)))/, /^(?:\{\{\{\{(?=[^\/]))/, /^(?:\{\{\{\{\/[^\s!"#%-,\.\/;->@\[-\^`\{-~]+(?=[=}\s\/.])\}\}\}\})/, /^(?:[^\x00]+?(?=(\{\{\{\{)))/, /^(?:[\s\S]*?--(~)?\}\})/, /^(?:\()/, /^(?:\))/, /^(?:\{\{\{\{)/, /^(?:\}\}\}\})/, /^(?:\{\{(~)?>)/, /^(?:\{\{(~)?#>)/, /^(?:\{\{(~)?#\*?)/, /^(?:\{\{(~)?\/)/, /^(?:\{\{(~)?\^\s*(~)?\}\})/, /^(?:\{\{(~)?\s*else\s*(~)?\}\})/, /^(?:\{\{(~)?\^)/, /^(?:\{\{(~)?\s*else\b)/, /^(?:\{\{(~)?\{)/, /^(?:\{\{(~)?&)/, /^(?:\{\{(~)?!--)/, /^(?:\{\{(~)?![\s\S]*?\}\})/, /^(?:\{\{(~)?\*?)/, /^(?:=)/, /^(?:\.\.)/, /^(?:\.(?=([=~}\s\/.)|])))/, /^(?:[\/.])/, /^(?:\s+)/, /^(?:\}(~)?\}\})/, /^(?:(~)?\}\})/, /^(?:"(\\["]|[^"])*")/, /^(?:'(\\[']|[^'])*')/, /^(?:@)/, /^(?:true(?=([~}\s)])))/, /^(?:false(?=([~}\s)])))/, /^(?:undefined(?=([~}\s)])))/, /^(?:null(?=([~}\s)])))/, /^(?:-?[0-9]+(?:\.[0-9]+)?(?=([~}\s)])))/, /^(?:as\s+\|)/, /^(?:\|)/, /^(?:([^\s!"#%-,\.\/;->@\[-\^`\{-~]+(?=([=~}\s\/.)|]))))/, /^(?:\[(\\\]|[^\]])*\])/, /^(?:.)/, /^(?:$)/];
        lexer2.conditions = { "mu": { "rules": [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44], "inclusive": false }, "emu": { "rules": [2], "inclusive": false }, "com": { "rules": [6], "inclusive": false }, "raw": { "rules": [3, 4, 5], "inclusive": false }, "INITIAL": { "rules": [0, 1, 44], "inclusive": true } };
        return lexer2;
      })();
      parser.lexer = lexer;
      function Parser() {
        this.yy = {};
      }
      Parser.prototype = parser;
      parser.Parser = Parser;
      return new Parser();
    })();
    exports["default"] = handlebars;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/node-types.js
var require_node_types = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/node-types.js"(exports) {
    "use strict";
    exports.__esModule = true;
    var NODE_TYPES = ["Program", "BlockStatement", "DecoratorBlock", "PartialStatement", "PartialBlockStatement", "Decorator", "MustacheStatement", "ContentStatement", "CommentStatement", "SubExpression", "PathExpression", "StringLiteral", "NumberLiteral", "BooleanLiteral", "UndefinedLiteral", "NullLiteral", "Hash", "HashPair"];
    exports.NODE_TYPES = NODE_TYPES;
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/visitor.js
var require_visitor = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/visitor.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    var _utils = require_utils();
    var _nodeTypes = require_node_types();
    function Visitor() {
      this.parents = [];
    }
    function isDispatchable(visitor, type) {
      return _utils.indexOf(_nodeTypes.NODE_TYPES, type) !== -1 || !(type in Visitor.prototype) && typeof visitor[type] === "function";
    }
    Visitor.prototype = {
      constructor: Visitor,
      mutating: false,
      // Visits a given value. If mutating, will replace the value if necessary.
      acceptKey: function acceptKey(node, name) {
        var value = this.accept(node[name]);
        if (this.mutating) {
          if (value && !isDispatchable(this, value.type)) {
            throw new _exception2["default"]('Unexpected node type "' + value.type + '" found when accepting ' + name + " on " + node.type);
          }
          node[name] = value;
        }
      },
      // Performs an accept operation with added sanity check to ensure
      // required keys are not removed.
      acceptRequired: function acceptRequired(node, name) {
        this.acceptKey(node, name);
        if (!node[name]) {
          throw new _exception2["default"](node.type + " requires " + name);
        }
      },
      // Traverses a given array. If mutating, empty respnses will be removed
      // for child elements.
      acceptArray: function acceptArray(array) {
        for (var i = 0, l = array.length; i < l; i++) {
          this.acceptKey(array, i);
          if (!array[i]) {
            array.splice(i, 1);
            i--;
            l--;
          }
        }
      },
      accept: function accept(object) {
        if (!object) {
          return;
        }
        if (!isDispatchable(this, object.type) || !this[object.type]) {
          throw new _exception2["default"]("Unknown type: " + object.type, object);
        }
        if (this.current) {
          this.parents.unshift(this.current);
        }
        this.current = object;
        var ret = this[object.type](object);
        this.current = this.parents.shift();
        if (!this.mutating || ret) {
          return ret;
        } else if (ret !== false) {
          return object;
        }
      },
      Program: function Program(program) {
        this.acceptArray(program.body);
      },
      MustacheStatement: visitSubExpression,
      Decorator: visitSubExpression,
      BlockStatement: visitBlock,
      DecoratorBlock: visitBlock,
      PartialStatement: visitPartial,
      PartialBlockStatement: function PartialBlockStatement(partial) {
        visitPartial.call(this, partial);
        this.acceptKey(partial, "program");
      },
      ContentStatement: function ContentStatement() {
      },
      CommentStatement: function CommentStatement() {
      },
      SubExpression: visitSubExpression,
      PathExpression: function PathExpression() {
      },
      StringLiteral: function StringLiteral() {
      },
      NumberLiteral: function NumberLiteral() {
      },
      BooleanLiteral: function BooleanLiteral() {
      },
      UndefinedLiteral: function UndefinedLiteral() {
      },
      NullLiteral: function NullLiteral() {
      },
      Hash: function Hash(hash) {
        this.acceptArray(hash.pairs);
      },
      HashPair: function HashPair(pair) {
        this.acceptRequired(pair, "value");
      }
    };
    function visitSubExpression(mustache) {
      this.acceptRequired(mustache, "path");
      this.acceptArray(mustache.params);
      this.acceptKey(mustache, "hash");
    }
    function visitBlock(block) {
      visitSubExpression.call(this, block);
      this.acceptKey(block, "program");
      this.acceptKey(block, "inverse");
    }
    function visitPartial(partial) {
      this.acceptRequired(partial, "name");
      this.acceptArray(partial.params);
      this.acceptKey(partial, "hash");
    }
    exports["default"] = Visitor;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/whitespace-control.js
var require_whitespace_control = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/whitespace-control.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _visitor = require_visitor();
    var _visitor2 = _interopRequireDefault(_visitor);
    function WhitespaceControl() {
      var options = arguments.length <= 0 || arguments[0] === void 0 ? {} : arguments[0];
      this.options = options;
    }
    WhitespaceControl.prototype = new _visitor2["default"]();
    WhitespaceControl.prototype.Program = function(program) {
      var doStandalone = !this.options.ignoreStandalone;
      var isRoot = !this.isRootSeen;
      this.isRootSeen = true;
      var body = program.body;
      for (var i = 0, l = body.length; i < l; i++) {
        var current = body[i], strip = this.accept(current);
        if (!strip) {
          continue;
        }
        var _isPrevWhitespace = isPrevWhitespace(body, i, isRoot), _isNextWhitespace = isNextWhitespace(body, i, isRoot), openStandalone = strip.openStandalone && _isPrevWhitespace, closeStandalone = strip.closeStandalone && _isNextWhitespace, inlineStandalone = strip.inlineStandalone && _isPrevWhitespace && _isNextWhitespace;
        if (strip.close) {
          omitRight(body, i, true);
        }
        if (strip.open) {
          omitLeft(body, i, true);
        }
        if (doStandalone && inlineStandalone) {
          omitRight(body, i);
          if (omitLeft(body, i)) {
            if (current.type === "PartialStatement") {
              current.indent = /(?:^|[^ \t])([ \t]+)$/.exec(body[i - 1].original)[1];
            }
          }
        }
        if (doStandalone && openStandalone) {
          omitRight((current.program || current.inverse).body);
          omitLeft(body, i);
        }
        if (doStandalone && closeStandalone) {
          omitRight(body, i);
          omitLeft((current.inverse || current.program).body);
        }
      }
      return program;
    };
    WhitespaceControl.prototype.BlockStatement = WhitespaceControl.prototype.DecoratorBlock = WhitespaceControl.prototype.PartialBlockStatement = function(block) {
      this.accept(block.program);
      this.accept(block.inverse);
      var program = block.program || block.inverse, inverse = block.program && block.inverse, firstInverse = inverse, lastInverse = inverse;
      if (inverse && inverse.chained) {
        firstInverse = inverse.body[0].program;
        while (lastInverse.chained) {
          lastInverse = lastInverse.body[lastInverse.body.length - 1].program;
        }
      }
      var strip = {
        open: block.openStrip.open,
        close: block.closeStrip.close,
        // Determine the standalone candiacy. Basically flag our content as being possibly standalone
        // so our parent can determine if we actually are standalone
        openStandalone: isNextWhitespace(program.body),
        closeStandalone: isPrevWhitespace((firstInverse || program).body)
      };
      if (block.openStrip.close) {
        omitRight(program.body, null, true);
      }
      if (inverse) {
        var inverseStrip = block.inverseStrip;
        if (inverseStrip.open) {
          omitLeft(program.body, null, true);
        }
        if (inverseStrip.close) {
          omitRight(firstInverse.body, null, true);
        }
        if (block.closeStrip.open) {
          omitLeft(lastInverse.body, null, true);
        }
        if (!this.options.ignoreStandalone && isPrevWhitespace(program.body) && isNextWhitespace(firstInverse.body)) {
          omitLeft(program.body);
          omitRight(firstInverse.body);
        }
      } else if (block.closeStrip.open) {
        omitLeft(program.body, null, true);
      }
      return strip;
    };
    WhitespaceControl.prototype.Decorator = WhitespaceControl.prototype.MustacheStatement = function(mustache) {
      return mustache.strip;
    };
    WhitespaceControl.prototype.PartialStatement = WhitespaceControl.prototype.CommentStatement = function(node) {
      var strip = node.strip || {};
      return {
        inlineStandalone: true,
        open: strip.open,
        close: strip.close
      };
    };
    function isPrevWhitespace(body, i, isRoot) {
      if (i === void 0) {
        i = body.length;
      }
      var prev = body[i - 1], sibling = body[i - 2];
      if (!prev) {
        return isRoot;
      }
      if (prev.type === "ContentStatement") {
        return (sibling || !isRoot ? /(?:^|\S)[^\S\n]*\n\s*$/ : /^\s*$|(?:^|\S)[^\S\n]*\n\s*$/).test(prev.original);
      }
    }
    function isNextWhitespace(body, i, isRoot) {
      if (i === void 0) {
        i = -1;
      }
      var next = body[i + 1], sibling = body[i + 2];
      if (!next) {
        return isRoot;
      }
      if (next.type === "ContentStatement") {
        return (sibling || !isRoot ? /^\s*?\r?\n/ : /^\s*?(\r?\n|$)/).test(next.original);
      }
    }
    function omitRight(body, i, multiple) {
      var current = body[i == null ? 0 : i + 1];
      if (!current || current.type !== "ContentStatement" || !multiple && current.rightStripped) {
        return;
      }
      var original = current.value;
      current.value = current.value.replace(multiple ? /^\s+/ : /^[ \t]*\r?\n?/, "");
      current.rightStripped = current.value !== original;
    }
    function omitLeft(body, i, multiple) {
      var current = body[i == null ? body.length - 1 : i - 1];
      if (!current || current.type !== "ContentStatement" || !multiple && current.leftStripped) {
        return;
      }
      var original = current.value;
      current.value = current.value.replace(multiple ? /(^|\S)\s+$/ : /(^|[^ \t])[ \t]+$/, "$1");
      current.leftStripped = current.value !== original;
      return current.leftStripped;
    }
    exports["default"] = WhitespaceControl;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/helpers.js
var require_helpers2 = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/helpers.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.SourceLocation = SourceLocation;
    exports.id = id;
    exports.stripFlags = stripFlags;
    exports.stripComment = stripComment;
    exports.preparePath = preparePath;
    exports.prepareMustache = prepareMustache;
    exports.prepareRawBlock = prepareRawBlock;
    exports.prepareBlock = prepareBlock;
    exports.prepareProgram = prepareProgram;
    exports.preparePartialBlock = preparePartialBlock;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    function validateClose(open, close) {
      close = close.path ? close.path.original : close;
      if (open.path.original !== close) {
        var errorNode = { loc: open.path.loc };
        throw new _exception2["default"](open.path.original + " doesn't match " + close, errorNode);
      }
    }
    function SourceLocation(source, locInfo) {
      this.source = source;
      this.start = {
        line: locInfo.first_line,
        column: locInfo.first_column
      };
      this.end = {
        line: locInfo.last_line,
        column: locInfo.last_column
      };
    }
    function id(token) {
      if (/^\[.*\]$/.test(token)) {
        return token.substring(1, token.length - 1);
      } else {
        return token;
      }
    }
    function stripFlags(open, close) {
      return {
        open: open.charAt(2) === "~",
        close: close.charAt(close.length - 3) === "~"
      };
    }
    function stripComment(comment) {
      return comment.replace(/^\{\{~?!-?-?/, "").replace(/-?-?~?\}\}$/, "");
    }
    function preparePath(data, parts, loc) {
      loc = this.locInfo(loc);
      var original = data ? "@" : "", dig = [], depth = 0;
      for (var i = 0, l = parts.length; i < l; i++) {
        var part = parts[i].part, isLiteral = parts[i].original !== part;
        original += (parts[i].separator || "") + part;
        if (!isLiteral && (part === ".." || part === "." || part === "this")) {
          if (dig.length > 0) {
            throw new _exception2["default"]("Invalid path: " + original, { loc });
          } else if (part === "..") {
            depth++;
          }
        } else {
          dig.push(part);
        }
      }
      return {
        type: "PathExpression",
        data,
        depth,
        parts: dig,
        original,
        loc
      };
    }
    function prepareMustache(path3, params, hash, open, strip, locInfo) {
      var escapeFlag = open.charAt(3) || open.charAt(2), escaped = escapeFlag !== "{" && escapeFlag !== "&";
      var decorator = /\*/.test(open);
      return {
        type: decorator ? "Decorator" : "MustacheStatement",
        path: path3,
        params,
        hash,
        escaped,
        strip,
        loc: this.locInfo(locInfo)
      };
    }
    function prepareRawBlock(openRawBlock, contents, close, locInfo) {
      validateClose(openRawBlock, close);
      locInfo = this.locInfo(locInfo);
      var program = {
        type: "Program",
        body: contents,
        strip: {},
        loc: locInfo
      };
      return {
        type: "BlockStatement",
        path: openRawBlock.path,
        params: openRawBlock.params,
        hash: openRawBlock.hash,
        program,
        openStrip: {},
        inverseStrip: {},
        closeStrip: {},
        loc: locInfo
      };
    }
    function prepareBlock(openBlock, program, inverseAndProgram, close, inverted, locInfo) {
      if (close && close.path) {
        validateClose(openBlock, close);
      }
      var decorator = /\*/.test(openBlock.open);
      program.blockParams = openBlock.blockParams;
      var inverse = void 0, inverseStrip = void 0;
      if (inverseAndProgram) {
        if (decorator) {
          throw new _exception2["default"]("Unexpected inverse block on decorator", inverseAndProgram);
        }
        if (inverseAndProgram.chain) {
          inverseAndProgram.program.body[0].closeStrip = close.strip;
        }
        inverseStrip = inverseAndProgram.strip;
        inverse = inverseAndProgram.program;
      }
      if (inverted) {
        inverted = inverse;
        inverse = program;
        program = inverted;
      }
      return {
        type: decorator ? "DecoratorBlock" : "BlockStatement",
        path: openBlock.path,
        params: openBlock.params,
        hash: openBlock.hash,
        program,
        inverse,
        openStrip: openBlock.strip,
        inverseStrip,
        closeStrip: close && close.strip,
        loc: this.locInfo(locInfo)
      };
    }
    function prepareProgram(statements, loc) {
      if (!loc && statements.length) {
        var firstLoc = statements[0].loc, lastLoc = statements[statements.length - 1].loc;
        if (firstLoc && lastLoc) {
          loc = {
            source: firstLoc.source,
            start: {
              line: firstLoc.start.line,
              column: firstLoc.start.column
            },
            end: {
              line: lastLoc.end.line,
              column: lastLoc.end.column
            }
          };
        }
      }
      return {
        type: "Program",
        body: statements,
        strip: {},
        loc
      };
    }
    function preparePartialBlock(open, program, close, locInfo) {
      validateClose(open, close);
      return {
        type: "PartialBlockStatement",
        name: open.path,
        params: open.params,
        hash: open.hash,
        program,
        openStrip: open.strip,
        closeStrip: close && close.strip,
        loc: this.locInfo(locInfo)
      };
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/base.js
var require_base2 = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/base.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.parseWithoutProcessing = parseWithoutProcessing;
    exports.parse = parse;
    function _interopRequireWildcard(obj) {
      if (obj && obj.__esModule) {
        return obj;
      } else {
        var newObj = {};
        if (obj != null) {
          for (var key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) newObj[key] = obj[key];
          }
        }
        newObj["default"] = obj;
        return newObj;
      }
    }
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _parser = require_parser();
    var _parser2 = _interopRequireDefault(_parser);
    var _whitespaceControl = require_whitespace_control();
    var _whitespaceControl2 = _interopRequireDefault(_whitespaceControl);
    var _helpers = require_helpers2();
    var Helpers = _interopRequireWildcard(_helpers);
    var _utils = require_utils();
    exports.parser = _parser2["default"];
    var yy = {};
    _utils.extend(yy, Helpers);
    function parseWithoutProcessing(input, options) {
      if (input.type === "Program") {
        return input;
      }
      _parser2["default"].yy = yy;
      yy.locInfo = function(locInfo) {
        return new yy.SourceLocation(options && options.srcName, locInfo);
      };
      var ast = _parser2["default"].parse(input);
      return ast;
    }
    function parse(input, options) {
      var ast = parseWithoutProcessing(input, options);
      var strip = new _whitespaceControl2["default"](options);
      return strip.accept(ast);
    }
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/compiler.js
var require_compiler = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/compiler.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.Compiler = Compiler;
    exports.precompile = precompile;
    exports.compile = compile;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    var _utils = require_utils();
    var _ast = require_ast();
    var _ast2 = _interopRequireDefault(_ast);
    var _nodeTypes = require_node_types();
    var slice = [].slice;
    function Compiler() {
    }
    Compiler.prototype = {
      compiler: Compiler,
      equals: function equals(other) {
        var len = this.opcodes.length;
        if (other.opcodes.length !== len) {
          return false;
        }
        for (var i = 0; i < len; i++) {
          var opcode = this.opcodes[i], otherOpcode = other.opcodes[i];
          if (opcode.opcode !== otherOpcode.opcode || !argEquals(opcode.args, otherOpcode.args)) {
            return false;
          }
        }
        len = this.children.length;
        for (var i = 0; i < len; i++) {
          if (!this.children[i].equals(other.children[i])) {
            return false;
          }
        }
        return true;
      },
      guid: 0,
      compile: function compile2(program, options) {
        this.sourceNode = [];
        this.opcodes = [];
        this.children = [];
        this.options = options;
        this.stringParams = options.stringParams;
        this.trackIds = options.trackIds;
        options.blockParams = options.blockParams || [];
        options.knownHelpers = _utils.extend(/* @__PURE__ */ Object.create(null), {
          helperMissing: true,
          blockHelperMissing: true,
          each: true,
          "if": true,
          unless: true,
          "with": true,
          log: true,
          lookup: true
        }, options.knownHelpers);
        return this.accept(program);
      },
      compileProgram: function compileProgram(program) {
        var childCompiler = new this.compiler(), result = childCompiler.compile(program, this.options), guid = this.guid++;
        this.usePartial = this.usePartial || result.usePartial;
        this.children[guid] = result;
        this.useDepths = this.useDepths || result.useDepths;
        return guid;
      },
      accept: function accept(node) {
        if (_utils.indexOf(_nodeTypes.NODE_TYPES, node.type) === -1 || !this[node.type]) {
          throw new _exception2["default"]("Unknown type: " + node.type, node);
        }
        this.sourceNode.unshift(node);
        var ret = this[node.type](node);
        this.sourceNode.shift();
        return ret;
      },
      Program: function Program(program) {
        validateBlockParams(program);
        this.options.blockParams.unshift(program.blockParams);
        var body = program.body, bodyLength = body.length;
        for (var i = 0; i < bodyLength; i++) {
          this.accept(body[i]);
        }
        this.options.blockParams.shift();
        this.isSimple = bodyLength === 1;
        this.blockParams = program.blockParams ? program.blockParams.length : 0;
        return this;
      },
      BlockStatement: function BlockStatement(block) {
        transformLiteralToPath(block);
        var program = block.program, inverse = block.inverse;
        program = program && this.compileProgram(program);
        inverse = inverse && this.compileProgram(inverse);
        var type = this.classifySexpr(block);
        if (type === "helper") {
          this.helperSexpr(block, program, inverse);
        } else if (type === "simple") {
          this.simpleSexpr(block);
          this.opcode("pushProgram", program);
          this.opcode("pushProgram", inverse);
          this.opcode("emptyHash");
          this.opcode("blockValue", block.path.original);
        } else {
          this.ambiguousSexpr(block, program, inverse);
          this.opcode("pushProgram", program);
          this.opcode("pushProgram", inverse);
          this.opcode("emptyHash");
          this.opcode("ambiguousBlockValue");
        }
        this.opcode("append");
      },
      DecoratorBlock: function DecoratorBlock(decorator) {
        var program = decorator.program && this.compileProgram(decorator.program);
        var params = this.setupFullMustacheParams(decorator, program, void 0), path3 = decorator.path;
        this.useDecorators = true;
        this.opcode("registerDecorator", params.length, path3.original);
      },
      PartialStatement: function PartialStatement(partial) {
        this.usePartial = true;
        var program = partial.program;
        if (program) {
          program = this.compileProgram(partial.program);
        }
        var params = partial.params;
        if (params.length > 1) {
          throw new _exception2["default"]("Unsupported number of partial arguments: " + params.length, partial);
        } else if (!params.length) {
          if (this.options.explicitPartialContext) {
            this.opcode("pushLiteral", "undefined");
          } else {
            params.push({ type: "PathExpression", parts: [], depth: 0 });
          }
        }
        var partialName = partial.name.original, isDynamic = partial.name.type === "SubExpression";
        if (isDynamic) {
          this.accept(partial.name);
        }
        this.setupFullMustacheParams(partial, program, void 0, true);
        var indent = partial.indent || "";
        if (this.options.preventIndent && indent) {
          this.opcode("appendContent", indent);
          indent = "";
        }
        this.opcode("invokePartial", isDynamic, partialName, indent);
        this.opcode("append");
      },
      PartialBlockStatement: function PartialBlockStatement(partialBlock) {
        this.PartialStatement(partialBlock);
      },
      MustacheStatement: function MustacheStatement(mustache) {
        this.SubExpression(mustache);
        if (mustache.escaped && !this.options.noEscape) {
          this.opcode("appendEscaped");
        } else {
          this.opcode("append");
        }
      },
      Decorator: function Decorator(decorator) {
        this.DecoratorBlock(decorator);
      },
      ContentStatement: function ContentStatement(content) {
        if (content.value != null && typeof content.value !== "string") {
          throw invalidAst(content, "value must be a string");
        }
        if (content.value) {
          this.opcode("appendContent", content.value);
        }
      },
      CommentStatement: function CommentStatement() {
      },
      SubExpression: function SubExpression(sexpr) {
        transformLiteralToPath(sexpr);
        var type = this.classifySexpr(sexpr);
        if (type === "simple") {
          this.simpleSexpr(sexpr);
        } else if (type === "helper") {
          this.helperSexpr(sexpr);
        } else {
          this.ambiguousSexpr(sexpr);
        }
      },
      ambiguousSexpr: function ambiguousSexpr(sexpr, program, inverse) {
        var path3 = sexpr.path, name = path3.parts[0], isBlock = program != null || inverse != null;
        this.opcode("getContext", validateDepth(path3));
        this.opcode("pushProgram", program);
        this.opcode("pushProgram", inverse);
        path3.strict = true;
        this.accept(path3);
        this.opcode("invokeAmbiguous", name, isBlock);
      },
      simpleSexpr: function simpleSexpr(sexpr) {
        var path3 = sexpr.path;
        path3.strict = true;
        this.accept(path3);
        this.opcode("resolvePossibleLambda");
      },
      helperSexpr: function helperSexpr(sexpr, program, inverse) {
        var params = this.setupFullMustacheParams(sexpr, program, inverse), path3 = sexpr.path, name = path3.parts[0];
        if (this.options.knownHelpers[name]) {
          this.opcode("invokeKnownHelper", params.length, name);
        } else if (this.options.knownHelpersOnly) {
          throw new _exception2["default"]("You specified knownHelpersOnly, but used the unknown helper " + name, sexpr);
        } else {
          path3.strict = true;
          path3.falsy = true;
          this.accept(path3);
          this.opcode("invokeHelper", params.length, path3.original, _ast2["default"].helpers.simpleId(path3));
        }
      },
      PathExpression: function PathExpression(path3) {
        var depth = validateDepth(path3);
        var parts = validateParts(path3);
        this.addDepth(depth);
        this.opcode("getContext", depth);
        var name = parts[0], scoped = _ast2["default"].helpers.scopedId(path3), blockParamId = !depth && !scoped && this.blockParamIndex(name);
        if (blockParamId) {
          this.opcode("lookupBlockParam", blockParamId, parts);
        } else if (!name) {
          this.opcode("pushContext");
        } else if (path3.data) {
          this.options.data = true;
          this.opcode("lookupData", depth, parts, path3.strict);
        } else {
          this.opcode("lookupOnContext", parts, path3.falsy, path3.strict, scoped);
        }
      },
      StringLiteral: function StringLiteral(string) {
        validateLiteral(string);
        this.opcode("pushString", string.value);
      },
      NumberLiteral: function NumberLiteral(number) {
        validateLiteral(number);
        this.opcode("pushLiteral", number.value);
      },
      BooleanLiteral: function BooleanLiteral(bool) {
        validateLiteral(bool);
        this.opcode("pushLiteral", bool.value);
      },
      UndefinedLiteral: function UndefinedLiteral() {
        this.opcode("pushLiteral", "undefined");
      },
      NullLiteral: function NullLiteral() {
        this.opcode("pushLiteral", "null");
      },
      Hash: function Hash(hash) {
        var pairs = hash.pairs, i = 0, l = void 0;
        if (!_utils.isArray(pairs)) {
          throw invalidAst(hash, "pairs must be an array");
        }
        l = pairs.length;
        for (var j = 0; j < l; j++) {
          if (!pairs[j] || typeof pairs[j].key !== "string") {
            throw invalidAst(hash, "pair keys must be strings");
          }
        }
        this.opcode("pushHash");
        for (; i < l; i++) {
          this.pushParam(pairs[i].value);
        }
        while (i--) {
          this.opcode("assignToHash", pairs[i].key);
        }
        this.opcode("popHash");
      },
      // HELPERS
      opcode: function opcode(name) {
        this.opcodes.push({
          opcode: name,
          args: slice.call(arguments, 1),
          loc: this.sourceNode[0].loc
        });
      },
      addDepth: function addDepth(depth) {
        if (!depth) {
          return;
        }
        this.useDepths = true;
      },
      classifySexpr: function classifySexpr(sexpr) {
        validateParts(sexpr.path);
        var isSimple = _ast2["default"].helpers.simpleId(sexpr.path);
        var isBlockParam = isSimple && !!this.blockParamIndex(sexpr.path.parts[0]);
        var isHelper = !isBlockParam && _ast2["default"].helpers.helperExpression(sexpr);
        var isEligible = !isBlockParam && (isHelper || isSimple);
        if (isEligible && !isHelper) {
          var _name = sexpr.path.parts[0], options = this.options;
          if (options.knownHelpers[_name]) {
            isHelper = true;
          } else if (options.knownHelpersOnly) {
            isEligible = false;
          }
        }
        if (isHelper) {
          return "helper";
        } else if (isEligible) {
          return "ambiguous";
        } else {
          return "simple";
        }
      },
      pushParams: function pushParams(params) {
        for (var i = 0, l = params.length; i < l; i++) {
          this.pushParam(params[i]);
        }
      },
      pushParam: function pushParam(val) {
        validateLiteral(val);
        var value = val.value != null ? val.value : val.original || "";
        var depth = validateDepth(val);
        if (this.stringParams) {
          if (typeof value !== "number" && typeof value !== "boolean") {
            value = String(value);
          }
          if (value.replace) {
            value = value.replace(/^(\.?\.\/)*/g, "").replace(/\//g, ".");
          }
          if (depth) {
            this.addDepth(depth);
          }
          this.opcode("getContext", depth);
          this.opcode("pushStringParam", value, val.type);
          if (val.type === "SubExpression") {
            this.accept(val);
          }
        } else {
          if (this.trackIds) {
            var blockParamIndex = void 0;
            if (val.parts && !_ast2["default"].helpers.scopedId(val) && !depth) {
              blockParamIndex = this.blockParamIndex(validateParts(val)[0]);
            }
            if (blockParamIndex) {
              var blockParamChild = val.parts.slice(1).join(".");
              this.opcode("pushId", "BlockParam", blockParamIndex, blockParamChild);
            } else {
              value = val.original || value;
              if (value.replace) {
                value = value.replace(/^this(?:\.|$)/, "").replace(/^\.\//, "").replace(/^\.$/, "");
              }
              this.opcode("pushId", val.type, value);
            }
          }
          this.accept(val);
        }
      },
      setupFullMustacheParams: function setupFullMustacheParams(sexpr, program, inverse, omitEmpty) {
        var params = sexpr.params;
        this.pushParams(params);
        this.opcode("pushProgram", program);
        this.opcode("pushProgram", inverse);
        if (sexpr.hash) {
          this.accept(sexpr.hash);
        } else {
          this.opcode("emptyHash", omitEmpty);
        }
        return params;
      },
      blockParamIndex: function blockParamIndex(name) {
        for (var depth = 0, len = this.options.blockParams.length; depth < len; depth++) {
          var blockParams = this.options.blockParams[depth], param = blockParams && _utils.indexOf(blockParams, name);
          if (blockParams && param >= 0) {
            return [depth, param];
          }
        }
      }
    };
    function precompile(input, options, env) {
      if (input == null || typeof input !== "string" && input.type !== "Program") {
        throw new _exception2["default"]("You must pass a string or Handlebars AST to Handlebars.precompile. You passed " + input);
      }
      options = options || {};
      if (!("data" in options)) {
        options.data = true;
      }
      if (options.compat) {
        options.useDepths = true;
      }
      var ast = env.parse(input, options), environment = new env.Compiler().compile(ast, options);
      return new env.JavaScriptCompiler().compile(environment, options);
    }
    function compile(input, options, env) {
      if (options === void 0) options = {};
      if (input == null || typeof input !== "string" && input.type !== "Program") {
        throw new _exception2["default"]("You must pass a string or Handlebars AST to Handlebars.compile. You passed " + input);
      }
      options = _utils.extend({}, options);
      if (!("data" in options)) {
        options.data = true;
      }
      if (options.compat) {
        options.useDepths = true;
      }
      var compiled = void 0;
      function compileInput() {
        var ast = env.parse(input, options), environment = new env.Compiler().compile(ast, options), templateSpec = new env.JavaScriptCompiler().compile(environment, options, void 0, true);
        return env.template(templateSpec);
      }
      function ret(context, execOptions) {
        if (!compiled) {
          compiled = compileInput();
        }
        return compiled.call(this, context, execOptions);
      }
      ret._setup = function(setupOptions) {
        if (!compiled) {
          compiled = compileInput();
        }
        return compiled._setup(setupOptions);
      };
      ret._child = function(i, data, blockParams, depths) {
        if (!compiled) {
          compiled = compileInput();
        }
        return compiled._child(i, data, blockParams, depths);
      };
      return ret;
    }
    function invalidAst(node, message) {
      return new _exception2["default"]("Invalid AST: " + node.type + " " + message, node);
    }
    function validateDepth(node) {
      var depth = node.depth;
      if (depth == null) {
        return 0;
      }
      if (typeof depth !== "number" || !isFinite(depth) || Math.floor(depth) !== depth || depth < 0) {
        throw invalidAst(node, "depth must be a non-negative integer");
      }
      return depth;
    }
    function validateLiteral(node) {
      var value = node.value;
      if (node.type === "StringLiteral" && typeof value !== "string") {
        throw invalidAst(node, "value must be a string");
      } else if (node.type === "NumberLiteral" && typeof value !== "number") {
        throw invalidAst(node, "value must be a number");
      } else if (node.type === "BooleanLiteral" && typeof value !== "boolean") {
        throw invalidAst(node, "value must be a boolean");
      }
    }
    function validateStringArray(node, value, name) {
      if (!_utils.isArray(value)) {
        throw invalidAst(node, name + " must be an array");
      }
      for (var i = 0; i < value.length; i++) {
        if (typeof value[i] !== "string") {
          throw invalidAst(node, name + " must only contain strings");
        }
      }
      return value;
    }
    function validateParts(path3) {
      return validateStringArray(path3, path3.parts, "parts");
    }
    function validateBlockParams(program) {
      if (program.blockParams != null) {
        validateStringArray(program, program.blockParams, "blockParams");
      }
    }
    function argEquals(a, b) {
      if (a === b) {
        return true;
      }
      if (_utils.isArray(a) && _utils.isArray(b) && a.length === b.length) {
        for (var i = 0; i < a.length; i++) {
          if (!argEquals(a[i], b[i])) {
            return false;
          }
        }
        return true;
      }
    }
    function transformLiteralToPath(sexpr) {
      if (!sexpr.path.parts) {
        var literal = sexpr.path;
        sexpr.path = {
          type: "PathExpression",
          data: false,
          depth: 0,
          parts: [literal.original + ""],
          original: literal.original + "",
          loc: literal.loc
        };
      }
    }
  }
});

// ../../node_modules/source-map/lib/base64.js
var require_base64 = __commonJS({
  "../../node_modules/source-map/lib/base64.js"(exports) {
    var intToCharMap = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("");
    exports.encode = function(number) {
      if (0 <= number && number < intToCharMap.length) {
        return intToCharMap[number];
      }
      throw new TypeError("Must be between 0 and 63: " + number);
    };
    exports.decode = function(charCode) {
      var bigA = 65;
      var bigZ = 90;
      var littleA = 97;
      var littleZ = 122;
      var zero = 48;
      var nine = 57;
      var plus = 43;
      var slash = 47;
      var littleOffset = 26;
      var numberOffset = 52;
      if (bigA <= charCode && charCode <= bigZ) {
        return charCode - bigA;
      }
      if (littleA <= charCode && charCode <= littleZ) {
        return charCode - littleA + littleOffset;
      }
      if (zero <= charCode && charCode <= nine) {
        return charCode - zero + numberOffset;
      }
      if (charCode == plus) {
        return 62;
      }
      if (charCode == slash) {
        return 63;
      }
      return -1;
    };
  }
});

// ../../node_modules/source-map/lib/base64-vlq.js
var require_base64_vlq = __commonJS({
  "../../node_modules/source-map/lib/base64-vlq.js"(exports) {
    var base64 = require_base64();
    var VLQ_BASE_SHIFT = 5;
    var VLQ_BASE = 1 << VLQ_BASE_SHIFT;
    var VLQ_BASE_MASK = VLQ_BASE - 1;
    var VLQ_CONTINUATION_BIT = VLQ_BASE;
    function toVLQSigned(aValue) {
      return aValue < 0 ? (-aValue << 1) + 1 : (aValue << 1) + 0;
    }
    function fromVLQSigned(aValue) {
      var isNegative = (aValue & 1) === 1;
      var shifted = aValue >> 1;
      return isNegative ? -shifted : shifted;
    }
    exports.encode = function base64VLQ_encode(aValue) {
      var encoded = "";
      var digit;
      var vlq = toVLQSigned(aValue);
      do {
        digit = vlq & VLQ_BASE_MASK;
        vlq >>>= VLQ_BASE_SHIFT;
        if (vlq > 0) {
          digit |= VLQ_CONTINUATION_BIT;
        }
        encoded += base64.encode(digit);
      } while (vlq > 0);
      return encoded;
    };
    exports.decode = function base64VLQ_decode(aStr, aIndex, aOutParam) {
      var strLen = aStr.length;
      var result = 0;
      var shift = 0;
      var continuation, digit;
      do {
        if (aIndex >= strLen) {
          throw new Error("Expected more digits in base 64 VLQ value.");
        }
        digit = base64.decode(aStr.charCodeAt(aIndex++));
        if (digit === -1) {
          throw new Error("Invalid base64 digit: " + aStr.charAt(aIndex - 1));
        }
        continuation = !!(digit & VLQ_CONTINUATION_BIT);
        digit &= VLQ_BASE_MASK;
        result = result + (digit << shift);
        shift += VLQ_BASE_SHIFT;
      } while (continuation);
      aOutParam.value = fromVLQSigned(result);
      aOutParam.rest = aIndex;
    };
  }
});

// ../../node_modules/source-map/lib/util.js
var require_util = __commonJS({
  "../../node_modules/source-map/lib/util.js"(exports) {
    function getArg(aArgs, aName, aDefaultValue) {
      if (aName in aArgs) {
        return aArgs[aName];
      } else if (arguments.length === 3) {
        return aDefaultValue;
      } else {
        throw new Error('"' + aName + '" is a required argument.');
      }
    }
    exports.getArg = getArg;
    var urlRegexp = /^(?:([\w+\-.]+):)?\/\/(?:(\w+:\w+)@)?([\w.-]*)(?::(\d+))?(.*)$/;
    var dataUrlRegexp = /^data:.+\,.+$/;
    function urlParse(aUrl) {
      var match = aUrl.match(urlRegexp);
      if (!match) {
        return null;
      }
      return {
        scheme: match[1],
        auth: match[2],
        host: match[3],
        port: match[4],
        path: match[5]
      };
    }
    exports.urlParse = urlParse;
    function urlGenerate(aParsedUrl) {
      var url = "";
      if (aParsedUrl.scheme) {
        url += aParsedUrl.scheme + ":";
      }
      url += "//";
      if (aParsedUrl.auth) {
        url += aParsedUrl.auth + "@";
      }
      if (aParsedUrl.host) {
        url += aParsedUrl.host;
      }
      if (aParsedUrl.port) {
        url += ":" + aParsedUrl.port;
      }
      if (aParsedUrl.path) {
        url += aParsedUrl.path;
      }
      return url;
    }
    exports.urlGenerate = urlGenerate;
    function normalize(aPath) {
      var path3 = aPath;
      var url = urlParse(aPath);
      if (url) {
        if (!url.path) {
          return aPath;
        }
        path3 = url.path;
      }
      var isAbsolute = exports.isAbsolute(path3);
      var parts = path3.split(/\/+/);
      for (var part, up = 0, i = parts.length - 1; i >= 0; i--) {
        part = parts[i];
        if (part === ".") {
          parts.splice(i, 1);
        } else if (part === "..") {
          up++;
        } else if (up > 0) {
          if (part === "") {
            parts.splice(i + 1, up);
            up = 0;
          } else {
            parts.splice(i, 2);
            up--;
          }
        }
      }
      path3 = parts.join("/");
      if (path3 === "") {
        path3 = isAbsolute ? "/" : ".";
      }
      if (url) {
        url.path = path3;
        return urlGenerate(url);
      }
      return path3;
    }
    exports.normalize = normalize;
    function join(aRoot, aPath) {
      if (aRoot === "") {
        aRoot = ".";
      }
      if (aPath === "") {
        aPath = ".";
      }
      var aPathUrl = urlParse(aPath);
      var aRootUrl = urlParse(aRoot);
      if (aRootUrl) {
        aRoot = aRootUrl.path || "/";
      }
      if (aPathUrl && !aPathUrl.scheme) {
        if (aRootUrl) {
          aPathUrl.scheme = aRootUrl.scheme;
        }
        return urlGenerate(aPathUrl);
      }
      if (aPathUrl || aPath.match(dataUrlRegexp)) {
        return aPath;
      }
      if (aRootUrl && !aRootUrl.host && !aRootUrl.path) {
        aRootUrl.host = aPath;
        return urlGenerate(aRootUrl);
      }
      var joined = aPath.charAt(0) === "/" ? aPath : normalize(aRoot.replace(/\/+$/, "") + "/" + aPath);
      if (aRootUrl) {
        aRootUrl.path = joined;
        return urlGenerate(aRootUrl);
      }
      return joined;
    }
    exports.join = join;
    exports.isAbsolute = function(aPath) {
      return aPath.charAt(0) === "/" || urlRegexp.test(aPath);
    };
    function relative(aRoot, aPath) {
      if (aRoot === "") {
        aRoot = ".";
      }
      aRoot = aRoot.replace(/\/$/, "");
      var level = 0;
      while (aPath.indexOf(aRoot + "/") !== 0) {
        var index = aRoot.lastIndexOf("/");
        if (index < 0) {
          return aPath;
        }
        aRoot = aRoot.slice(0, index);
        if (aRoot.match(/^([^\/]+:\/)?\/*$/)) {
          return aPath;
        }
        ++level;
      }
      return Array(level + 1).join("../") + aPath.substr(aRoot.length + 1);
    }
    exports.relative = relative;
    var supportsNullProto = (function() {
      var obj = /* @__PURE__ */ Object.create(null);
      return !("__proto__" in obj);
    })();
    function identity(s) {
      return s;
    }
    function toSetString(aStr) {
      if (isProtoString(aStr)) {
        return "$" + aStr;
      }
      return aStr;
    }
    exports.toSetString = supportsNullProto ? identity : toSetString;
    function fromSetString(aStr) {
      if (isProtoString(aStr)) {
        return aStr.slice(1);
      }
      return aStr;
    }
    exports.fromSetString = supportsNullProto ? identity : fromSetString;
    function isProtoString(s) {
      if (!s) {
        return false;
      }
      var length = s.length;
      if (length < 9) {
        return false;
      }
      if (s.charCodeAt(length - 1) !== 95 || s.charCodeAt(length - 2) !== 95 || s.charCodeAt(length - 3) !== 111 || s.charCodeAt(length - 4) !== 116 || s.charCodeAt(length - 5) !== 111 || s.charCodeAt(length - 6) !== 114 || s.charCodeAt(length - 7) !== 112 || s.charCodeAt(length - 8) !== 95 || s.charCodeAt(length - 9) !== 95) {
        return false;
      }
      for (var i = length - 10; i >= 0; i--) {
        if (s.charCodeAt(i) !== 36) {
          return false;
        }
      }
      return true;
    }
    function compareByOriginalPositions(mappingA, mappingB, onlyCompareOriginal) {
      var cmp = strcmp(mappingA.source, mappingB.source);
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.originalLine - mappingB.originalLine;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.originalColumn - mappingB.originalColumn;
      if (cmp !== 0 || onlyCompareOriginal) {
        return cmp;
      }
      cmp = mappingA.generatedColumn - mappingB.generatedColumn;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.generatedLine - mappingB.generatedLine;
      if (cmp !== 0) {
        return cmp;
      }
      return strcmp(mappingA.name, mappingB.name);
    }
    exports.compareByOriginalPositions = compareByOriginalPositions;
    function compareByGeneratedPositionsDeflated(mappingA, mappingB, onlyCompareGenerated) {
      var cmp = mappingA.generatedLine - mappingB.generatedLine;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.generatedColumn - mappingB.generatedColumn;
      if (cmp !== 0 || onlyCompareGenerated) {
        return cmp;
      }
      cmp = strcmp(mappingA.source, mappingB.source);
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.originalLine - mappingB.originalLine;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.originalColumn - mappingB.originalColumn;
      if (cmp !== 0) {
        return cmp;
      }
      return strcmp(mappingA.name, mappingB.name);
    }
    exports.compareByGeneratedPositionsDeflated = compareByGeneratedPositionsDeflated;
    function strcmp(aStr1, aStr2) {
      if (aStr1 === aStr2) {
        return 0;
      }
      if (aStr1 === null) {
        return 1;
      }
      if (aStr2 === null) {
        return -1;
      }
      if (aStr1 > aStr2) {
        return 1;
      }
      return -1;
    }
    function compareByGeneratedPositionsInflated(mappingA, mappingB) {
      var cmp = mappingA.generatedLine - mappingB.generatedLine;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.generatedColumn - mappingB.generatedColumn;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = strcmp(mappingA.source, mappingB.source);
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.originalLine - mappingB.originalLine;
      if (cmp !== 0) {
        return cmp;
      }
      cmp = mappingA.originalColumn - mappingB.originalColumn;
      if (cmp !== 0) {
        return cmp;
      }
      return strcmp(mappingA.name, mappingB.name);
    }
    exports.compareByGeneratedPositionsInflated = compareByGeneratedPositionsInflated;
    function parseSourceMapInput(str) {
      return JSON.parse(str.replace(/^\)]}'[^\n]*\n/, ""));
    }
    exports.parseSourceMapInput = parseSourceMapInput;
    function computeSourceURL(sourceRoot, sourceURL, sourceMapURL) {
      sourceURL = sourceURL || "";
      if (sourceRoot) {
        if (sourceRoot[sourceRoot.length - 1] !== "/" && sourceURL[0] !== "/") {
          sourceRoot += "/";
        }
        sourceURL = sourceRoot + sourceURL;
      }
      if (sourceMapURL) {
        var parsed = urlParse(sourceMapURL);
        if (!parsed) {
          throw new Error("sourceMapURL could not be parsed");
        }
        if (parsed.path) {
          var index = parsed.path.lastIndexOf("/");
          if (index >= 0) {
            parsed.path = parsed.path.substring(0, index + 1);
          }
        }
        sourceURL = join(urlGenerate(parsed), sourceURL);
      }
      return normalize(sourceURL);
    }
    exports.computeSourceURL = computeSourceURL;
  }
});

// ../../node_modules/source-map/lib/array-set.js
var require_array_set = __commonJS({
  "../../node_modules/source-map/lib/array-set.js"(exports) {
    var util = require_util();
    var has = Object.prototype.hasOwnProperty;
    var hasNativeMap = typeof Map !== "undefined";
    function ArraySet() {
      this._array = [];
      this._set = hasNativeMap ? /* @__PURE__ */ new Map() : /* @__PURE__ */ Object.create(null);
    }
    ArraySet.fromArray = function ArraySet_fromArray(aArray, aAllowDuplicates) {
      var set = new ArraySet();
      for (var i = 0, len = aArray.length; i < len; i++) {
        set.add(aArray[i], aAllowDuplicates);
      }
      return set;
    };
    ArraySet.prototype.size = function ArraySet_size() {
      return hasNativeMap ? this._set.size : Object.getOwnPropertyNames(this._set).length;
    };
    ArraySet.prototype.add = function ArraySet_add(aStr, aAllowDuplicates) {
      var sStr = hasNativeMap ? aStr : util.toSetString(aStr);
      var isDuplicate = hasNativeMap ? this.has(aStr) : has.call(this._set, sStr);
      var idx = this._array.length;
      if (!isDuplicate || aAllowDuplicates) {
        this._array.push(aStr);
      }
      if (!isDuplicate) {
        if (hasNativeMap) {
          this._set.set(aStr, idx);
        } else {
          this._set[sStr] = idx;
        }
      }
    };
    ArraySet.prototype.has = function ArraySet_has(aStr) {
      if (hasNativeMap) {
        return this._set.has(aStr);
      } else {
        var sStr = util.toSetString(aStr);
        return has.call(this._set, sStr);
      }
    };
    ArraySet.prototype.indexOf = function ArraySet_indexOf(aStr) {
      if (hasNativeMap) {
        var idx = this._set.get(aStr);
        if (idx >= 0) {
          return idx;
        }
      } else {
        var sStr = util.toSetString(aStr);
        if (has.call(this._set, sStr)) {
          return this._set[sStr];
        }
      }
      throw new Error('"' + aStr + '" is not in the set.');
    };
    ArraySet.prototype.at = function ArraySet_at(aIdx) {
      if (aIdx >= 0 && aIdx < this._array.length) {
        return this._array[aIdx];
      }
      throw new Error("No element indexed by " + aIdx);
    };
    ArraySet.prototype.toArray = function ArraySet_toArray() {
      return this._array.slice();
    };
    exports.ArraySet = ArraySet;
  }
});

// ../../node_modules/source-map/lib/mapping-list.js
var require_mapping_list = __commonJS({
  "../../node_modules/source-map/lib/mapping-list.js"(exports) {
    var util = require_util();
    function generatedPositionAfter(mappingA, mappingB) {
      var lineA = mappingA.generatedLine;
      var lineB = mappingB.generatedLine;
      var columnA = mappingA.generatedColumn;
      var columnB = mappingB.generatedColumn;
      return lineB > lineA || lineB == lineA && columnB >= columnA || util.compareByGeneratedPositionsInflated(mappingA, mappingB) <= 0;
    }
    function MappingList() {
      this._array = [];
      this._sorted = true;
      this._last = { generatedLine: -1, generatedColumn: 0 };
    }
    MappingList.prototype.unsortedForEach = function MappingList_forEach(aCallback, aThisArg) {
      this._array.forEach(aCallback, aThisArg);
    };
    MappingList.prototype.add = function MappingList_add(aMapping) {
      if (generatedPositionAfter(this._last, aMapping)) {
        this._last = aMapping;
        this._array.push(aMapping);
      } else {
        this._sorted = false;
        this._array.push(aMapping);
      }
    };
    MappingList.prototype.toArray = function MappingList_toArray() {
      if (!this._sorted) {
        this._array.sort(util.compareByGeneratedPositionsInflated);
        this._sorted = true;
      }
      return this._array;
    };
    exports.MappingList = MappingList;
  }
});

// ../../node_modules/source-map/lib/source-map-generator.js
var require_source_map_generator = __commonJS({
  "../../node_modules/source-map/lib/source-map-generator.js"(exports) {
    var base64VLQ = require_base64_vlq();
    var util = require_util();
    var ArraySet = require_array_set().ArraySet;
    var MappingList = require_mapping_list().MappingList;
    function SourceMapGenerator(aArgs) {
      if (!aArgs) {
        aArgs = {};
      }
      this._file = util.getArg(aArgs, "file", null);
      this._sourceRoot = util.getArg(aArgs, "sourceRoot", null);
      this._skipValidation = util.getArg(aArgs, "skipValidation", false);
      this._sources = new ArraySet();
      this._names = new ArraySet();
      this._mappings = new MappingList();
      this._sourcesContents = null;
    }
    SourceMapGenerator.prototype._version = 3;
    SourceMapGenerator.fromSourceMap = function SourceMapGenerator_fromSourceMap(aSourceMapConsumer) {
      var sourceRoot = aSourceMapConsumer.sourceRoot;
      var generator = new SourceMapGenerator({
        file: aSourceMapConsumer.file,
        sourceRoot
      });
      aSourceMapConsumer.eachMapping(function(mapping) {
        var newMapping = {
          generated: {
            line: mapping.generatedLine,
            column: mapping.generatedColumn
          }
        };
        if (mapping.source != null) {
          newMapping.source = mapping.source;
          if (sourceRoot != null) {
            newMapping.source = util.relative(sourceRoot, newMapping.source);
          }
          newMapping.original = {
            line: mapping.originalLine,
            column: mapping.originalColumn
          };
          if (mapping.name != null) {
            newMapping.name = mapping.name;
          }
        }
        generator.addMapping(newMapping);
      });
      aSourceMapConsumer.sources.forEach(function(sourceFile) {
        var sourceRelative = sourceFile;
        if (sourceRoot !== null) {
          sourceRelative = util.relative(sourceRoot, sourceFile);
        }
        if (!generator._sources.has(sourceRelative)) {
          generator._sources.add(sourceRelative);
        }
        var content = aSourceMapConsumer.sourceContentFor(sourceFile);
        if (content != null) {
          generator.setSourceContent(sourceFile, content);
        }
      });
      return generator;
    };
    SourceMapGenerator.prototype.addMapping = function SourceMapGenerator_addMapping(aArgs) {
      var generated = util.getArg(aArgs, "generated");
      var original = util.getArg(aArgs, "original", null);
      var source = util.getArg(aArgs, "source", null);
      var name = util.getArg(aArgs, "name", null);
      if (!this._skipValidation) {
        this._validateMapping(generated, original, source, name);
      }
      if (source != null) {
        source = String(source);
        if (!this._sources.has(source)) {
          this._sources.add(source);
        }
      }
      if (name != null) {
        name = String(name);
        if (!this._names.has(name)) {
          this._names.add(name);
        }
      }
      this._mappings.add({
        generatedLine: generated.line,
        generatedColumn: generated.column,
        originalLine: original != null && original.line,
        originalColumn: original != null && original.column,
        source,
        name
      });
    };
    SourceMapGenerator.prototype.setSourceContent = function SourceMapGenerator_setSourceContent(aSourceFile, aSourceContent) {
      var source = aSourceFile;
      if (this._sourceRoot != null) {
        source = util.relative(this._sourceRoot, source);
      }
      if (aSourceContent != null) {
        if (!this._sourcesContents) {
          this._sourcesContents = /* @__PURE__ */ Object.create(null);
        }
        this._sourcesContents[util.toSetString(source)] = aSourceContent;
      } else if (this._sourcesContents) {
        delete this._sourcesContents[util.toSetString(source)];
        if (Object.keys(this._sourcesContents).length === 0) {
          this._sourcesContents = null;
        }
      }
    };
    SourceMapGenerator.prototype.applySourceMap = function SourceMapGenerator_applySourceMap(aSourceMapConsumer, aSourceFile, aSourceMapPath) {
      var sourceFile = aSourceFile;
      if (aSourceFile == null) {
        if (aSourceMapConsumer.file == null) {
          throw new Error(
            `SourceMapGenerator.prototype.applySourceMap requires either an explicit source file, or the source map's "file" property. Both were omitted.`
          );
        }
        sourceFile = aSourceMapConsumer.file;
      }
      var sourceRoot = this._sourceRoot;
      if (sourceRoot != null) {
        sourceFile = util.relative(sourceRoot, sourceFile);
      }
      var newSources = new ArraySet();
      var newNames = new ArraySet();
      this._mappings.unsortedForEach(function(mapping) {
        if (mapping.source === sourceFile && mapping.originalLine != null) {
          var original = aSourceMapConsumer.originalPositionFor({
            line: mapping.originalLine,
            column: mapping.originalColumn
          });
          if (original.source != null) {
            mapping.source = original.source;
            if (aSourceMapPath != null) {
              mapping.source = util.join(aSourceMapPath, mapping.source);
            }
            if (sourceRoot != null) {
              mapping.source = util.relative(sourceRoot, mapping.source);
            }
            mapping.originalLine = original.line;
            mapping.originalColumn = original.column;
            if (original.name != null) {
              mapping.name = original.name;
            }
          }
        }
        var source = mapping.source;
        if (source != null && !newSources.has(source)) {
          newSources.add(source);
        }
        var name = mapping.name;
        if (name != null && !newNames.has(name)) {
          newNames.add(name);
        }
      }, this);
      this._sources = newSources;
      this._names = newNames;
      aSourceMapConsumer.sources.forEach(function(sourceFile2) {
        var content = aSourceMapConsumer.sourceContentFor(sourceFile2);
        if (content != null) {
          if (aSourceMapPath != null) {
            sourceFile2 = util.join(aSourceMapPath, sourceFile2);
          }
          if (sourceRoot != null) {
            sourceFile2 = util.relative(sourceRoot, sourceFile2);
          }
          this.setSourceContent(sourceFile2, content);
        }
      }, this);
    };
    SourceMapGenerator.prototype._validateMapping = function SourceMapGenerator_validateMapping(aGenerated, aOriginal, aSource, aName) {
      if (aOriginal && typeof aOriginal.line !== "number" && typeof aOriginal.column !== "number") {
        throw new Error(
          "original.line and original.column are not numbers -- you probably meant to omit the original mapping entirely and only map the generated position. If so, pass null for the original mapping instead of an object with empty or null values."
        );
      }
      if (aGenerated && "line" in aGenerated && "column" in aGenerated && aGenerated.line > 0 && aGenerated.column >= 0 && !aOriginal && !aSource && !aName) {
        return;
      } else if (aGenerated && "line" in aGenerated && "column" in aGenerated && aOriginal && "line" in aOriginal && "column" in aOriginal && aGenerated.line > 0 && aGenerated.column >= 0 && aOriginal.line > 0 && aOriginal.column >= 0 && aSource) {
        return;
      } else {
        throw new Error("Invalid mapping: " + JSON.stringify({
          generated: aGenerated,
          source: aSource,
          original: aOriginal,
          name: aName
        }));
      }
    };
    SourceMapGenerator.prototype._serializeMappings = function SourceMapGenerator_serializeMappings() {
      var previousGeneratedColumn = 0;
      var previousGeneratedLine = 1;
      var previousOriginalColumn = 0;
      var previousOriginalLine = 0;
      var previousName = 0;
      var previousSource = 0;
      var result = "";
      var next;
      var mapping;
      var nameIdx;
      var sourceIdx;
      var mappings = this._mappings.toArray();
      for (var i = 0, len = mappings.length; i < len; i++) {
        mapping = mappings[i];
        next = "";
        if (mapping.generatedLine !== previousGeneratedLine) {
          previousGeneratedColumn = 0;
          while (mapping.generatedLine !== previousGeneratedLine) {
            next += ";";
            previousGeneratedLine++;
          }
        } else {
          if (i > 0) {
            if (!util.compareByGeneratedPositionsInflated(mapping, mappings[i - 1])) {
              continue;
            }
            next += ",";
          }
        }
        next += base64VLQ.encode(mapping.generatedColumn - previousGeneratedColumn);
        previousGeneratedColumn = mapping.generatedColumn;
        if (mapping.source != null) {
          sourceIdx = this._sources.indexOf(mapping.source);
          next += base64VLQ.encode(sourceIdx - previousSource);
          previousSource = sourceIdx;
          next += base64VLQ.encode(mapping.originalLine - 1 - previousOriginalLine);
          previousOriginalLine = mapping.originalLine - 1;
          next += base64VLQ.encode(mapping.originalColumn - previousOriginalColumn);
          previousOriginalColumn = mapping.originalColumn;
          if (mapping.name != null) {
            nameIdx = this._names.indexOf(mapping.name);
            next += base64VLQ.encode(nameIdx - previousName);
            previousName = nameIdx;
          }
        }
        result += next;
      }
      return result;
    };
    SourceMapGenerator.prototype._generateSourcesContent = function SourceMapGenerator_generateSourcesContent(aSources, aSourceRoot) {
      return aSources.map(function(source) {
        if (!this._sourcesContents) {
          return null;
        }
        if (aSourceRoot != null) {
          source = util.relative(aSourceRoot, source);
        }
        var key = util.toSetString(source);
        return Object.prototype.hasOwnProperty.call(this._sourcesContents, key) ? this._sourcesContents[key] : null;
      }, this);
    };
    SourceMapGenerator.prototype.toJSON = function SourceMapGenerator_toJSON() {
      var map = {
        version: this._version,
        sources: this._sources.toArray(),
        names: this._names.toArray(),
        mappings: this._serializeMappings()
      };
      if (this._file != null) {
        map.file = this._file;
      }
      if (this._sourceRoot != null) {
        map.sourceRoot = this._sourceRoot;
      }
      if (this._sourcesContents) {
        map.sourcesContent = this._generateSourcesContent(map.sources, map.sourceRoot);
      }
      return map;
    };
    SourceMapGenerator.prototype.toString = function SourceMapGenerator_toString() {
      return JSON.stringify(this.toJSON());
    };
    exports.SourceMapGenerator = SourceMapGenerator;
  }
});

// ../../node_modules/source-map/lib/binary-search.js
var require_binary_search = __commonJS({
  "../../node_modules/source-map/lib/binary-search.js"(exports) {
    exports.GREATEST_LOWER_BOUND = 1;
    exports.LEAST_UPPER_BOUND = 2;
    function recursiveSearch(aLow, aHigh, aNeedle, aHaystack, aCompare, aBias) {
      var mid = Math.floor((aHigh - aLow) / 2) + aLow;
      var cmp = aCompare(aNeedle, aHaystack[mid], true);
      if (cmp === 0) {
        return mid;
      } else if (cmp > 0) {
        if (aHigh - mid > 1) {
          return recursiveSearch(mid, aHigh, aNeedle, aHaystack, aCompare, aBias);
        }
        if (aBias == exports.LEAST_UPPER_BOUND) {
          return aHigh < aHaystack.length ? aHigh : -1;
        } else {
          return mid;
        }
      } else {
        if (mid - aLow > 1) {
          return recursiveSearch(aLow, mid, aNeedle, aHaystack, aCompare, aBias);
        }
        if (aBias == exports.LEAST_UPPER_BOUND) {
          return mid;
        } else {
          return aLow < 0 ? -1 : aLow;
        }
      }
    }
    exports.search = function search(aNeedle, aHaystack, aCompare, aBias) {
      if (aHaystack.length === 0) {
        return -1;
      }
      var index = recursiveSearch(
        -1,
        aHaystack.length,
        aNeedle,
        aHaystack,
        aCompare,
        aBias || exports.GREATEST_LOWER_BOUND
      );
      if (index < 0) {
        return -1;
      }
      while (index - 1 >= 0) {
        if (aCompare(aHaystack[index], aHaystack[index - 1], true) !== 0) {
          break;
        }
        --index;
      }
      return index;
    };
  }
});

// ../../node_modules/source-map/lib/quick-sort.js
var require_quick_sort = __commonJS({
  "../../node_modules/source-map/lib/quick-sort.js"(exports) {
    function swap(ary, x, y) {
      var temp = ary[x];
      ary[x] = ary[y];
      ary[y] = temp;
    }
    function randomIntInRange(low, high) {
      return Math.round(low + Math.random() * (high - low));
    }
    function doQuickSort(ary, comparator, p, r) {
      if (p < r) {
        var pivotIndex = randomIntInRange(p, r);
        var i = p - 1;
        swap(ary, pivotIndex, r);
        var pivot = ary[r];
        for (var j = p; j < r; j++) {
          if (comparator(ary[j], pivot) <= 0) {
            i += 1;
            swap(ary, i, j);
          }
        }
        swap(ary, i + 1, j);
        var q = i + 1;
        doQuickSort(ary, comparator, p, q - 1);
        doQuickSort(ary, comparator, q + 1, r);
      }
    }
    exports.quickSort = function(ary, comparator) {
      doQuickSort(ary, comparator, 0, ary.length - 1);
    };
  }
});

// ../../node_modules/source-map/lib/source-map-consumer.js
var require_source_map_consumer = __commonJS({
  "../../node_modules/source-map/lib/source-map-consumer.js"(exports) {
    var util = require_util();
    var binarySearch = require_binary_search();
    var ArraySet = require_array_set().ArraySet;
    var base64VLQ = require_base64_vlq();
    var quickSort = require_quick_sort().quickSort;
    function SourceMapConsumer(aSourceMap, aSourceMapURL) {
      var sourceMap = aSourceMap;
      if (typeof aSourceMap === "string") {
        sourceMap = util.parseSourceMapInput(aSourceMap);
      }
      return sourceMap.sections != null ? new IndexedSourceMapConsumer(sourceMap, aSourceMapURL) : new BasicSourceMapConsumer(sourceMap, aSourceMapURL);
    }
    SourceMapConsumer.fromSourceMap = function(aSourceMap, aSourceMapURL) {
      return BasicSourceMapConsumer.fromSourceMap(aSourceMap, aSourceMapURL);
    };
    SourceMapConsumer.prototype._version = 3;
    SourceMapConsumer.prototype.__generatedMappings = null;
    Object.defineProperty(SourceMapConsumer.prototype, "_generatedMappings", {
      configurable: true,
      enumerable: true,
      get: function() {
        if (!this.__generatedMappings) {
          this._parseMappings(this._mappings, this.sourceRoot);
        }
        return this.__generatedMappings;
      }
    });
    SourceMapConsumer.prototype.__originalMappings = null;
    Object.defineProperty(SourceMapConsumer.prototype, "_originalMappings", {
      configurable: true,
      enumerable: true,
      get: function() {
        if (!this.__originalMappings) {
          this._parseMappings(this._mappings, this.sourceRoot);
        }
        return this.__originalMappings;
      }
    });
    SourceMapConsumer.prototype._charIsMappingSeparator = function SourceMapConsumer_charIsMappingSeparator(aStr, index) {
      var c = aStr.charAt(index);
      return c === ";" || c === ",";
    };
    SourceMapConsumer.prototype._parseMappings = function SourceMapConsumer_parseMappings(aStr, aSourceRoot) {
      throw new Error("Subclasses must implement _parseMappings");
    };
    SourceMapConsumer.GENERATED_ORDER = 1;
    SourceMapConsumer.ORIGINAL_ORDER = 2;
    SourceMapConsumer.GREATEST_LOWER_BOUND = 1;
    SourceMapConsumer.LEAST_UPPER_BOUND = 2;
    SourceMapConsumer.prototype.eachMapping = function SourceMapConsumer_eachMapping(aCallback, aContext, aOrder) {
      var context = aContext || null;
      var order = aOrder || SourceMapConsumer.GENERATED_ORDER;
      var mappings;
      switch (order) {
        case SourceMapConsumer.GENERATED_ORDER:
          mappings = this._generatedMappings;
          break;
        case SourceMapConsumer.ORIGINAL_ORDER:
          mappings = this._originalMappings;
          break;
        default:
          throw new Error("Unknown order of iteration.");
      }
      var sourceRoot = this.sourceRoot;
      mappings.map(function(mapping) {
        var source = mapping.source === null ? null : this._sources.at(mapping.source);
        source = util.computeSourceURL(sourceRoot, source, this._sourceMapURL);
        return {
          source,
          generatedLine: mapping.generatedLine,
          generatedColumn: mapping.generatedColumn,
          originalLine: mapping.originalLine,
          originalColumn: mapping.originalColumn,
          name: mapping.name === null ? null : this._names.at(mapping.name)
        };
      }, this).forEach(aCallback, context);
    };
    SourceMapConsumer.prototype.allGeneratedPositionsFor = function SourceMapConsumer_allGeneratedPositionsFor(aArgs) {
      var line = util.getArg(aArgs, "line");
      var needle = {
        source: util.getArg(aArgs, "source"),
        originalLine: line,
        originalColumn: util.getArg(aArgs, "column", 0)
      };
      needle.source = this._findSourceIndex(needle.source);
      if (needle.source < 0) {
        return [];
      }
      var mappings = [];
      var index = this._findMapping(
        needle,
        this._originalMappings,
        "originalLine",
        "originalColumn",
        util.compareByOriginalPositions,
        binarySearch.LEAST_UPPER_BOUND
      );
      if (index >= 0) {
        var mapping = this._originalMappings[index];
        if (aArgs.column === void 0) {
          var originalLine = mapping.originalLine;
          while (mapping && mapping.originalLine === originalLine) {
            mappings.push({
              line: util.getArg(mapping, "generatedLine", null),
              column: util.getArg(mapping, "generatedColumn", null),
              lastColumn: util.getArg(mapping, "lastGeneratedColumn", null)
            });
            mapping = this._originalMappings[++index];
          }
        } else {
          var originalColumn = mapping.originalColumn;
          while (mapping && mapping.originalLine === line && mapping.originalColumn == originalColumn) {
            mappings.push({
              line: util.getArg(mapping, "generatedLine", null),
              column: util.getArg(mapping, "generatedColumn", null),
              lastColumn: util.getArg(mapping, "lastGeneratedColumn", null)
            });
            mapping = this._originalMappings[++index];
          }
        }
      }
      return mappings;
    };
    exports.SourceMapConsumer = SourceMapConsumer;
    function BasicSourceMapConsumer(aSourceMap, aSourceMapURL) {
      var sourceMap = aSourceMap;
      if (typeof aSourceMap === "string") {
        sourceMap = util.parseSourceMapInput(aSourceMap);
      }
      var version = util.getArg(sourceMap, "version");
      var sources = util.getArg(sourceMap, "sources");
      var names = util.getArg(sourceMap, "names", []);
      var sourceRoot = util.getArg(sourceMap, "sourceRoot", null);
      var sourcesContent = util.getArg(sourceMap, "sourcesContent", null);
      var mappings = util.getArg(sourceMap, "mappings");
      var file = util.getArg(sourceMap, "file", null);
      if (version != this._version) {
        throw new Error("Unsupported version: " + version);
      }
      if (sourceRoot) {
        sourceRoot = util.normalize(sourceRoot);
      }
      sources = sources.map(String).map(util.normalize).map(function(source) {
        return sourceRoot && util.isAbsolute(sourceRoot) && util.isAbsolute(source) ? util.relative(sourceRoot, source) : source;
      });
      this._names = ArraySet.fromArray(names.map(String), true);
      this._sources = ArraySet.fromArray(sources, true);
      this._absoluteSources = this._sources.toArray().map(function(s) {
        return util.computeSourceURL(sourceRoot, s, aSourceMapURL);
      });
      this.sourceRoot = sourceRoot;
      this.sourcesContent = sourcesContent;
      this._mappings = mappings;
      this._sourceMapURL = aSourceMapURL;
      this.file = file;
    }
    BasicSourceMapConsumer.prototype = Object.create(SourceMapConsumer.prototype);
    BasicSourceMapConsumer.prototype.consumer = SourceMapConsumer;
    BasicSourceMapConsumer.prototype._findSourceIndex = function(aSource) {
      var relativeSource = aSource;
      if (this.sourceRoot != null) {
        relativeSource = util.relative(this.sourceRoot, relativeSource);
      }
      if (this._sources.has(relativeSource)) {
        return this._sources.indexOf(relativeSource);
      }
      var i;
      for (i = 0; i < this._absoluteSources.length; ++i) {
        if (this._absoluteSources[i] == aSource) {
          return i;
        }
      }
      return -1;
    };
    BasicSourceMapConsumer.fromSourceMap = function SourceMapConsumer_fromSourceMap(aSourceMap, aSourceMapURL) {
      var smc = Object.create(BasicSourceMapConsumer.prototype);
      var names = smc._names = ArraySet.fromArray(aSourceMap._names.toArray(), true);
      var sources = smc._sources = ArraySet.fromArray(aSourceMap._sources.toArray(), true);
      smc.sourceRoot = aSourceMap._sourceRoot;
      smc.sourcesContent = aSourceMap._generateSourcesContent(
        smc._sources.toArray(),
        smc.sourceRoot
      );
      smc.file = aSourceMap._file;
      smc._sourceMapURL = aSourceMapURL;
      smc._absoluteSources = smc._sources.toArray().map(function(s) {
        return util.computeSourceURL(smc.sourceRoot, s, aSourceMapURL);
      });
      var generatedMappings = aSourceMap._mappings.toArray().slice();
      var destGeneratedMappings = smc.__generatedMappings = [];
      var destOriginalMappings = smc.__originalMappings = [];
      for (var i = 0, length = generatedMappings.length; i < length; i++) {
        var srcMapping = generatedMappings[i];
        var destMapping = new Mapping();
        destMapping.generatedLine = srcMapping.generatedLine;
        destMapping.generatedColumn = srcMapping.generatedColumn;
        if (srcMapping.source) {
          destMapping.source = sources.indexOf(srcMapping.source);
          destMapping.originalLine = srcMapping.originalLine;
          destMapping.originalColumn = srcMapping.originalColumn;
          if (srcMapping.name) {
            destMapping.name = names.indexOf(srcMapping.name);
          }
          destOriginalMappings.push(destMapping);
        }
        destGeneratedMappings.push(destMapping);
      }
      quickSort(smc.__originalMappings, util.compareByOriginalPositions);
      return smc;
    };
    BasicSourceMapConsumer.prototype._version = 3;
    Object.defineProperty(BasicSourceMapConsumer.prototype, "sources", {
      get: function() {
        return this._absoluteSources.slice();
      }
    });
    function Mapping() {
      this.generatedLine = 0;
      this.generatedColumn = 0;
      this.source = null;
      this.originalLine = null;
      this.originalColumn = null;
      this.name = null;
    }
    BasicSourceMapConsumer.prototype._parseMappings = function SourceMapConsumer_parseMappings(aStr, aSourceRoot) {
      var generatedLine = 1;
      var previousGeneratedColumn = 0;
      var previousOriginalLine = 0;
      var previousOriginalColumn = 0;
      var previousSource = 0;
      var previousName = 0;
      var length = aStr.length;
      var index = 0;
      var cachedSegments = {};
      var temp = {};
      var originalMappings = [];
      var generatedMappings = [];
      var mapping, str, segment, end, value;
      while (index < length) {
        if (aStr.charAt(index) === ";") {
          generatedLine++;
          index++;
          previousGeneratedColumn = 0;
        } else if (aStr.charAt(index) === ",") {
          index++;
        } else {
          mapping = new Mapping();
          mapping.generatedLine = generatedLine;
          for (end = index; end < length; end++) {
            if (this._charIsMappingSeparator(aStr, end)) {
              break;
            }
          }
          str = aStr.slice(index, end);
          segment = cachedSegments[str];
          if (segment) {
            index += str.length;
          } else {
            segment = [];
            while (index < end) {
              base64VLQ.decode(aStr, index, temp);
              value = temp.value;
              index = temp.rest;
              segment.push(value);
            }
            if (segment.length === 2) {
              throw new Error("Found a source, but no line and column");
            }
            if (segment.length === 3) {
              throw new Error("Found a source and line, but no column");
            }
            cachedSegments[str] = segment;
          }
          mapping.generatedColumn = previousGeneratedColumn + segment[0];
          previousGeneratedColumn = mapping.generatedColumn;
          if (segment.length > 1) {
            mapping.source = previousSource + segment[1];
            previousSource += segment[1];
            mapping.originalLine = previousOriginalLine + segment[2];
            previousOriginalLine = mapping.originalLine;
            mapping.originalLine += 1;
            mapping.originalColumn = previousOriginalColumn + segment[3];
            previousOriginalColumn = mapping.originalColumn;
            if (segment.length > 4) {
              mapping.name = previousName + segment[4];
              previousName += segment[4];
            }
          }
          generatedMappings.push(mapping);
          if (typeof mapping.originalLine === "number") {
            originalMappings.push(mapping);
          }
        }
      }
      quickSort(generatedMappings, util.compareByGeneratedPositionsDeflated);
      this.__generatedMappings = generatedMappings;
      quickSort(originalMappings, util.compareByOriginalPositions);
      this.__originalMappings = originalMappings;
    };
    BasicSourceMapConsumer.prototype._findMapping = function SourceMapConsumer_findMapping(aNeedle, aMappings, aLineName, aColumnName, aComparator, aBias) {
      if (aNeedle[aLineName] <= 0) {
        throw new TypeError("Line must be greater than or equal to 1, got " + aNeedle[aLineName]);
      }
      if (aNeedle[aColumnName] < 0) {
        throw new TypeError("Column must be greater than or equal to 0, got " + aNeedle[aColumnName]);
      }
      return binarySearch.search(aNeedle, aMappings, aComparator, aBias);
    };
    BasicSourceMapConsumer.prototype.computeColumnSpans = function SourceMapConsumer_computeColumnSpans() {
      for (var index = 0; index < this._generatedMappings.length; ++index) {
        var mapping = this._generatedMappings[index];
        if (index + 1 < this._generatedMappings.length) {
          var nextMapping = this._generatedMappings[index + 1];
          if (mapping.generatedLine === nextMapping.generatedLine) {
            mapping.lastGeneratedColumn = nextMapping.generatedColumn - 1;
            continue;
          }
        }
        mapping.lastGeneratedColumn = Infinity;
      }
    };
    BasicSourceMapConsumer.prototype.originalPositionFor = function SourceMapConsumer_originalPositionFor(aArgs) {
      var needle = {
        generatedLine: util.getArg(aArgs, "line"),
        generatedColumn: util.getArg(aArgs, "column")
      };
      var index = this._findMapping(
        needle,
        this._generatedMappings,
        "generatedLine",
        "generatedColumn",
        util.compareByGeneratedPositionsDeflated,
        util.getArg(aArgs, "bias", SourceMapConsumer.GREATEST_LOWER_BOUND)
      );
      if (index >= 0) {
        var mapping = this._generatedMappings[index];
        if (mapping.generatedLine === needle.generatedLine) {
          var source = util.getArg(mapping, "source", null);
          if (source !== null) {
            source = this._sources.at(source);
            source = util.computeSourceURL(this.sourceRoot, source, this._sourceMapURL);
          }
          var name = util.getArg(mapping, "name", null);
          if (name !== null) {
            name = this._names.at(name);
          }
          return {
            source,
            line: util.getArg(mapping, "originalLine", null),
            column: util.getArg(mapping, "originalColumn", null),
            name
          };
        }
      }
      return {
        source: null,
        line: null,
        column: null,
        name: null
      };
    };
    BasicSourceMapConsumer.prototype.hasContentsOfAllSources = function BasicSourceMapConsumer_hasContentsOfAllSources() {
      if (!this.sourcesContent) {
        return false;
      }
      return this.sourcesContent.length >= this._sources.size() && !this.sourcesContent.some(function(sc) {
        return sc == null;
      });
    };
    BasicSourceMapConsumer.prototype.sourceContentFor = function SourceMapConsumer_sourceContentFor(aSource, nullOnMissing) {
      if (!this.sourcesContent) {
        return null;
      }
      var index = this._findSourceIndex(aSource);
      if (index >= 0) {
        return this.sourcesContent[index];
      }
      var relativeSource = aSource;
      if (this.sourceRoot != null) {
        relativeSource = util.relative(this.sourceRoot, relativeSource);
      }
      var url;
      if (this.sourceRoot != null && (url = util.urlParse(this.sourceRoot))) {
        var fileUriAbsPath = relativeSource.replace(/^file:\/\//, "");
        if (url.scheme == "file" && this._sources.has(fileUriAbsPath)) {
          return this.sourcesContent[this._sources.indexOf(fileUriAbsPath)];
        }
        if ((!url.path || url.path == "/") && this._sources.has("/" + relativeSource)) {
          return this.sourcesContent[this._sources.indexOf("/" + relativeSource)];
        }
      }
      if (nullOnMissing) {
        return null;
      } else {
        throw new Error('"' + relativeSource + '" is not in the SourceMap.');
      }
    };
    BasicSourceMapConsumer.prototype.generatedPositionFor = function SourceMapConsumer_generatedPositionFor(aArgs) {
      var source = util.getArg(aArgs, "source");
      source = this._findSourceIndex(source);
      if (source < 0) {
        return {
          line: null,
          column: null,
          lastColumn: null
        };
      }
      var needle = {
        source,
        originalLine: util.getArg(aArgs, "line"),
        originalColumn: util.getArg(aArgs, "column")
      };
      var index = this._findMapping(
        needle,
        this._originalMappings,
        "originalLine",
        "originalColumn",
        util.compareByOriginalPositions,
        util.getArg(aArgs, "bias", SourceMapConsumer.GREATEST_LOWER_BOUND)
      );
      if (index >= 0) {
        var mapping = this._originalMappings[index];
        if (mapping.source === needle.source) {
          return {
            line: util.getArg(mapping, "generatedLine", null),
            column: util.getArg(mapping, "generatedColumn", null),
            lastColumn: util.getArg(mapping, "lastGeneratedColumn", null)
          };
        }
      }
      return {
        line: null,
        column: null,
        lastColumn: null
      };
    };
    exports.BasicSourceMapConsumer = BasicSourceMapConsumer;
    function IndexedSourceMapConsumer(aSourceMap, aSourceMapURL) {
      var sourceMap = aSourceMap;
      if (typeof aSourceMap === "string") {
        sourceMap = util.parseSourceMapInput(aSourceMap);
      }
      var version = util.getArg(sourceMap, "version");
      var sections = util.getArg(sourceMap, "sections");
      if (version != this._version) {
        throw new Error("Unsupported version: " + version);
      }
      this._sources = new ArraySet();
      this._names = new ArraySet();
      var lastOffset = {
        line: -1,
        column: 0
      };
      this._sections = sections.map(function(s) {
        if (s.url) {
          throw new Error("Support for url field in sections not implemented.");
        }
        var offset = util.getArg(s, "offset");
        var offsetLine = util.getArg(offset, "line");
        var offsetColumn = util.getArg(offset, "column");
        if (offsetLine < lastOffset.line || offsetLine === lastOffset.line && offsetColumn < lastOffset.column) {
          throw new Error("Section offsets must be ordered and non-overlapping.");
        }
        lastOffset = offset;
        return {
          generatedOffset: {
            // The offset fields are 0-based, but we use 1-based indices when
            // encoding/decoding from VLQ.
            generatedLine: offsetLine + 1,
            generatedColumn: offsetColumn + 1
          },
          consumer: new SourceMapConsumer(util.getArg(s, "map"), aSourceMapURL)
        };
      });
    }
    IndexedSourceMapConsumer.prototype = Object.create(SourceMapConsumer.prototype);
    IndexedSourceMapConsumer.prototype.constructor = SourceMapConsumer;
    IndexedSourceMapConsumer.prototype._version = 3;
    Object.defineProperty(IndexedSourceMapConsumer.prototype, "sources", {
      get: function() {
        var sources = [];
        for (var i = 0; i < this._sections.length; i++) {
          for (var j = 0; j < this._sections[i].consumer.sources.length; j++) {
            sources.push(this._sections[i].consumer.sources[j]);
          }
        }
        return sources;
      }
    });
    IndexedSourceMapConsumer.prototype.originalPositionFor = function IndexedSourceMapConsumer_originalPositionFor(aArgs) {
      var needle = {
        generatedLine: util.getArg(aArgs, "line"),
        generatedColumn: util.getArg(aArgs, "column")
      };
      var sectionIndex = binarySearch.search(
        needle,
        this._sections,
        function(needle2, section2) {
          var cmp = needle2.generatedLine - section2.generatedOffset.generatedLine;
          if (cmp) {
            return cmp;
          }
          return needle2.generatedColumn - section2.generatedOffset.generatedColumn;
        }
      );
      var section = this._sections[sectionIndex];
      if (!section) {
        return {
          source: null,
          line: null,
          column: null,
          name: null
        };
      }
      return section.consumer.originalPositionFor({
        line: needle.generatedLine - (section.generatedOffset.generatedLine - 1),
        column: needle.generatedColumn - (section.generatedOffset.generatedLine === needle.generatedLine ? section.generatedOffset.generatedColumn - 1 : 0),
        bias: aArgs.bias
      });
    };
    IndexedSourceMapConsumer.prototype.hasContentsOfAllSources = function IndexedSourceMapConsumer_hasContentsOfAllSources() {
      return this._sections.every(function(s) {
        return s.consumer.hasContentsOfAllSources();
      });
    };
    IndexedSourceMapConsumer.prototype.sourceContentFor = function IndexedSourceMapConsumer_sourceContentFor(aSource, nullOnMissing) {
      for (var i = 0; i < this._sections.length; i++) {
        var section = this._sections[i];
        var content = section.consumer.sourceContentFor(aSource, true);
        if (content) {
          return content;
        }
      }
      if (nullOnMissing) {
        return null;
      } else {
        throw new Error('"' + aSource + '" is not in the SourceMap.');
      }
    };
    IndexedSourceMapConsumer.prototype.generatedPositionFor = function IndexedSourceMapConsumer_generatedPositionFor(aArgs) {
      for (var i = 0; i < this._sections.length; i++) {
        var section = this._sections[i];
        if (section.consumer._findSourceIndex(util.getArg(aArgs, "source")) === -1) {
          continue;
        }
        var generatedPosition = section.consumer.generatedPositionFor(aArgs);
        if (generatedPosition) {
          var ret = {
            line: generatedPosition.line + (section.generatedOffset.generatedLine - 1),
            column: generatedPosition.column + (section.generatedOffset.generatedLine === generatedPosition.line ? section.generatedOffset.generatedColumn - 1 : 0)
          };
          return ret;
        }
      }
      return {
        line: null,
        column: null
      };
    };
    IndexedSourceMapConsumer.prototype._parseMappings = function IndexedSourceMapConsumer_parseMappings(aStr, aSourceRoot) {
      this.__generatedMappings = [];
      this.__originalMappings = [];
      for (var i = 0; i < this._sections.length; i++) {
        var section = this._sections[i];
        var sectionMappings = section.consumer._generatedMappings;
        for (var j = 0; j < sectionMappings.length; j++) {
          var mapping = sectionMappings[j];
          var source = section.consumer._sources.at(mapping.source);
          source = util.computeSourceURL(section.consumer.sourceRoot, source, this._sourceMapURL);
          this._sources.add(source);
          source = this._sources.indexOf(source);
          var name = null;
          if (mapping.name) {
            name = section.consumer._names.at(mapping.name);
            this._names.add(name);
            name = this._names.indexOf(name);
          }
          var adjustedMapping = {
            source,
            generatedLine: mapping.generatedLine + (section.generatedOffset.generatedLine - 1),
            generatedColumn: mapping.generatedColumn + (section.generatedOffset.generatedLine === mapping.generatedLine ? section.generatedOffset.generatedColumn - 1 : 0),
            originalLine: mapping.originalLine,
            originalColumn: mapping.originalColumn,
            name
          };
          this.__generatedMappings.push(adjustedMapping);
          if (typeof adjustedMapping.originalLine === "number") {
            this.__originalMappings.push(adjustedMapping);
          }
        }
      }
      quickSort(this.__generatedMappings, util.compareByGeneratedPositionsDeflated);
      quickSort(this.__originalMappings, util.compareByOriginalPositions);
    };
    exports.IndexedSourceMapConsumer = IndexedSourceMapConsumer;
  }
});

// ../../node_modules/source-map/lib/source-node.js
var require_source_node = __commonJS({
  "../../node_modules/source-map/lib/source-node.js"(exports) {
    var SourceMapGenerator = require_source_map_generator().SourceMapGenerator;
    var util = require_util();
    var REGEX_NEWLINE = /(\r?\n)/;
    var NEWLINE_CODE = 10;
    var isSourceNode = "$$$isSourceNode$$$";
    function SourceNode(aLine, aColumn, aSource, aChunks, aName) {
      this.children = [];
      this.sourceContents = {};
      this.line = aLine == null ? null : aLine;
      this.column = aColumn == null ? null : aColumn;
      this.source = aSource == null ? null : aSource;
      this.name = aName == null ? null : aName;
      this[isSourceNode] = true;
      if (aChunks != null) this.add(aChunks);
    }
    SourceNode.fromStringWithSourceMap = function SourceNode_fromStringWithSourceMap(aGeneratedCode, aSourceMapConsumer, aRelativePath) {
      var node = new SourceNode();
      var remainingLines = aGeneratedCode.split(REGEX_NEWLINE);
      var remainingLinesIndex = 0;
      var shiftNextLine = function() {
        var lineContents = getNextLine();
        var newLine = getNextLine() || "";
        return lineContents + newLine;
        function getNextLine() {
          return remainingLinesIndex < remainingLines.length ? remainingLines[remainingLinesIndex++] : void 0;
        }
      };
      var lastGeneratedLine = 1, lastGeneratedColumn = 0;
      var lastMapping = null;
      aSourceMapConsumer.eachMapping(function(mapping) {
        if (lastMapping !== null) {
          if (lastGeneratedLine < mapping.generatedLine) {
            addMappingWithCode(lastMapping, shiftNextLine());
            lastGeneratedLine++;
            lastGeneratedColumn = 0;
          } else {
            var nextLine = remainingLines[remainingLinesIndex] || "";
            var code = nextLine.substr(0, mapping.generatedColumn - lastGeneratedColumn);
            remainingLines[remainingLinesIndex] = nextLine.substr(mapping.generatedColumn - lastGeneratedColumn);
            lastGeneratedColumn = mapping.generatedColumn;
            addMappingWithCode(lastMapping, code);
            lastMapping = mapping;
            return;
          }
        }
        while (lastGeneratedLine < mapping.generatedLine) {
          node.add(shiftNextLine());
          lastGeneratedLine++;
        }
        if (lastGeneratedColumn < mapping.generatedColumn) {
          var nextLine = remainingLines[remainingLinesIndex] || "";
          node.add(nextLine.substr(0, mapping.generatedColumn));
          remainingLines[remainingLinesIndex] = nextLine.substr(mapping.generatedColumn);
          lastGeneratedColumn = mapping.generatedColumn;
        }
        lastMapping = mapping;
      }, this);
      if (remainingLinesIndex < remainingLines.length) {
        if (lastMapping) {
          addMappingWithCode(lastMapping, shiftNextLine());
        }
        node.add(remainingLines.splice(remainingLinesIndex).join(""));
      }
      aSourceMapConsumer.sources.forEach(function(sourceFile) {
        var content = aSourceMapConsumer.sourceContentFor(sourceFile);
        if (content != null) {
          if (aRelativePath != null) {
            sourceFile = util.join(aRelativePath, sourceFile);
          }
          node.setSourceContent(sourceFile, content);
        }
      });
      return node;
      function addMappingWithCode(mapping, code) {
        if (mapping === null || mapping.source === void 0) {
          node.add(code);
        } else {
          var source = aRelativePath ? util.join(aRelativePath, mapping.source) : mapping.source;
          node.add(new SourceNode(
            mapping.originalLine,
            mapping.originalColumn,
            source,
            code,
            mapping.name
          ));
        }
      }
    };
    SourceNode.prototype.add = function SourceNode_add(aChunk) {
      if (Array.isArray(aChunk)) {
        aChunk.forEach(function(chunk) {
          this.add(chunk);
        }, this);
      } else if (aChunk[isSourceNode] || typeof aChunk === "string") {
        if (aChunk) {
          this.children.push(aChunk);
        }
      } else {
        throw new TypeError(
          "Expected a SourceNode, string, or an array of SourceNodes and strings. Got " + aChunk
        );
      }
      return this;
    };
    SourceNode.prototype.prepend = function SourceNode_prepend(aChunk) {
      if (Array.isArray(aChunk)) {
        for (var i = aChunk.length - 1; i >= 0; i--) {
          this.prepend(aChunk[i]);
        }
      } else if (aChunk[isSourceNode] || typeof aChunk === "string") {
        this.children.unshift(aChunk);
      } else {
        throw new TypeError(
          "Expected a SourceNode, string, or an array of SourceNodes and strings. Got " + aChunk
        );
      }
      return this;
    };
    SourceNode.prototype.walk = function SourceNode_walk(aFn) {
      var chunk;
      for (var i = 0, len = this.children.length; i < len; i++) {
        chunk = this.children[i];
        if (chunk[isSourceNode]) {
          chunk.walk(aFn);
        } else {
          if (chunk !== "") {
            aFn(chunk, {
              source: this.source,
              line: this.line,
              column: this.column,
              name: this.name
            });
          }
        }
      }
    };
    SourceNode.prototype.join = function SourceNode_join(aSep) {
      var newChildren;
      var i;
      var len = this.children.length;
      if (len > 0) {
        newChildren = [];
        for (i = 0; i < len - 1; i++) {
          newChildren.push(this.children[i]);
          newChildren.push(aSep);
        }
        newChildren.push(this.children[i]);
        this.children = newChildren;
      }
      return this;
    };
    SourceNode.prototype.replaceRight = function SourceNode_replaceRight(aPattern, aReplacement) {
      var lastChild = this.children[this.children.length - 1];
      if (lastChild[isSourceNode]) {
        lastChild.replaceRight(aPattern, aReplacement);
      } else if (typeof lastChild === "string") {
        this.children[this.children.length - 1] = lastChild.replace(aPattern, aReplacement);
      } else {
        this.children.push("".replace(aPattern, aReplacement));
      }
      return this;
    };
    SourceNode.prototype.setSourceContent = function SourceNode_setSourceContent(aSourceFile, aSourceContent) {
      this.sourceContents[util.toSetString(aSourceFile)] = aSourceContent;
    };
    SourceNode.prototype.walkSourceContents = function SourceNode_walkSourceContents(aFn) {
      for (var i = 0, len = this.children.length; i < len; i++) {
        if (this.children[i][isSourceNode]) {
          this.children[i].walkSourceContents(aFn);
        }
      }
      var sources = Object.keys(this.sourceContents);
      for (var i = 0, len = sources.length; i < len; i++) {
        aFn(util.fromSetString(sources[i]), this.sourceContents[sources[i]]);
      }
    };
    SourceNode.prototype.toString = function SourceNode_toString() {
      var str = "";
      this.walk(function(chunk) {
        str += chunk;
      });
      return str;
    };
    SourceNode.prototype.toStringWithSourceMap = function SourceNode_toStringWithSourceMap(aArgs) {
      var generated = {
        code: "",
        line: 1,
        column: 0
      };
      var map = new SourceMapGenerator(aArgs);
      var sourceMappingActive = false;
      var lastOriginalSource = null;
      var lastOriginalLine = null;
      var lastOriginalColumn = null;
      var lastOriginalName = null;
      this.walk(function(chunk, original) {
        generated.code += chunk;
        if (original.source !== null && original.line !== null && original.column !== null) {
          if (lastOriginalSource !== original.source || lastOriginalLine !== original.line || lastOriginalColumn !== original.column || lastOriginalName !== original.name) {
            map.addMapping({
              source: original.source,
              original: {
                line: original.line,
                column: original.column
              },
              generated: {
                line: generated.line,
                column: generated.column
              },
              name: original.name
            });
          }
          lastOriginalSource = original.source;
          lastOriginalLine = original.line;
          lastOriginalColumn = original.column;
          lastOriginalName = original.name;
          sourceMappingActive = true;
        } else if (sourceMappingActive) {
          map.addMapping({
            generated: {
              line: generated.line,
              column: generated.column
            }
          });
          lastOriginalSource = null;
          sourceMappingActive = false;
        }
        for (var idx = 0, length = chunk.length; idx < length; idx++) {
          if (chunk.charCodeAt(idx) === NEWLINE_CODE) {
            generated.line++;
            generated.column = 0;
            if (idx + 1 === length) {
              lastOriginalSource = null;
              sourceMappingActive = false;
            } else if (sourceMappingActive) {
              map.addMapping({
                source: original.source,
                original: {
                  line: original.line,
                  column: original.column
                },
                generated: {
                  line: generated.line,
                  column: generated.column
                },
                name: original.name
              });
            }
          } else {
            generated.column++;
          }
        }
      });
      this.walkSourceContents(function(sourceFile, sourceContent) {
        map.setSourceContent(sourceFile, sourceContent);
      });
      return { code: generated.code, map };
    };
    exports.SourceNode = SourceNode;
  }
});

// ../../node_modules/source-map/source-map.js
var require_source_map = __commonJS({
  "../../node_modules/source-map/source-map.js"(exports) {
    exports.SourceMapGenerator = require_source_map_generator().SourceMapGenerator;
    exports.SourceMapConsumer = require_source_map_consumer().SourceMapConsumer;
    exports.SourceNode = require_source_node().SourceNode;
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/code-gen.js
var require_code_gen = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/code-gen.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.safeJsonLiteral = safeJsonLiteral;
    var _utils = require_utils();
    var NEEDS_ESCAPING = /[\x00-\x1f\\"\u2028\u2029<\ud800-\udfff]/;
    var SCRIPT_DELIMITERS = /<(?=!--|\/?script)/gi;
    function escapeScriptDelimiters(code) {
      return code.replace(SCRIPT_DELIMITERS, "\\u003C");
    }
    function escapeSurrogate(surrogate) {
      return "\\u" + surrogate.charCodeAt(0).toString(16);
    }
    function safeJsonLiteral(value) {
      return escapeScriptDelimiters(JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029").replace(/[\ud800-\udfff]/g, escapeSurrogate));
    }
    var SourceNode = void 0;
    try {
      if (typeof define !== "function" || !define.amd) {
        SourceMap = require_source_map();
        SourceNode = SourceMap.SourceNode;
      }
    } catch (err) {
    }
    var SourceMap;
    if (!SourceNode) {
      SourceNode = function(line, column, srcFile, chunks) {
        this.src = "";
        if (chunks) {
          this.add(chunks);
        }
      };
      SourceNode.prototype = {
        add: function add(chunks) {
          if (_utils.isArray(chunks)) {
            chunks = chunks.join("");
          }
          this.src += chunks;
        },
        prepend: function prepend(chunks) {
          if (_utils.isArray(chunks)) {
            chunks = chunks.join("");
          }
          this.src = chunks + this.src;
        },
        toStringWithSourceMap: function toStringWithSourceMap() {
          return { code: this.toString() };
        },
        toString: function toString() {
          return this.src;
        }
      };
    }
    function castChunk(chunk, codeGen, loc) {
      if (_utils.isArray(chunk)) {
        var ret = [];
        for (var i = 0, len = chunk.length; i < len; i++) {
          ret.push(codeGen.wrap(chunk[i], loc));
        }
        return ret;
      } else if (typeof chunk === "boolean" || typeof chunk === "number") {
        return chunk + "";
      }
      return chunk;
    }
    function CodeGen(srcFile) {
      this.srcFile = srcFile;
      this.source = [];
    }
    CodeGen.prototype = {
      isEmpty: function isEmpty() {
        return !this.source.length;
      },
      prepend: function prepend(source, loc) {
        this.source.unshift(this.wrap(source, loc));
      },
      push: function push(source, loc) {
        this.source.push(this.wrap(source, loc));
      },
      merge: function merge() {
        var source = this.empty();
        this.each(function(line) {
          source.add(["  ", line, "\n"]);
        });
        return source;
      },
      each: function each(iter) {
        for (var i = 0, len = this.source.length; i < len; i++) {
          iter(this.source[i]);
        }
      },
      empty: function empty() {
        var loc = this.currentLocation || { start: {} };
        return new SourceNode(loc.start.line, loc.start.column, this.srcFile);
      },
      wrap: function wrap(chunk) {
        var loc = arguments.length <= 1 || arguments[1] === void 0 ? this.currentLocation || { start: {} } : arguments[1];
        if (chunk instanceof SourceNode) {
          return chunk;
        }
        chunk = castChunk(chunk, this, loc);
        return new SourceNode(loc.start.line, loc.start.column, this.srcFile, chunk);
      },
      functionCall: function functionCall(fn, type, params) {
        params = this.generateList(params);
        return this.wrap([fn, type ? "." + type + "(" : "(", params, ")"]);
      },
      quotedString: function quotedString(str) {
        str = str + "";
        if (!NEEDS_ESCAPING.test(str)) {
          return '"' + str + '"';
        }
        return safeJsonLiteral(str);
      },
      objectLiteral: function objectLiteral(obj) {
        var _this = this;
        var pairs = [];
        Object.keys(obj).forEach(function(key) {
          var value = castChunk(obj[key], _this);
          if (value !== "undefined") {
            pairs.push([_this.quotedString(key), ":", value]);
          }
        });
        var ret = this.generateList(pairs);
        ret.prepend("{");
        ret.add("}");
        return ret;
      },
      generateList: function generateList(entries) {
        var ret = this.empty();
        for (var i = 0, len = entries.length; i < len; i++) {
          if (i) {
            ret.add(",");
          }
          ret.add(castChunk(entries[i], this));
        }
        return ret;
      },
      generateArray: function generateArray(entries) {
        var ret = this.generateList(entries);
        ret.prepend("[");
        ret.add("]");
        return ret;
      }
    };
    exports["default"] = CodeGen;
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/javascript-compiler.js
var require_javascript_compiler = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/javascript-compiler.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _base = require_base();
    var _exception = require_exception();
    var _exception2 = _interopRequireDefault(_exception);
    var _utils = require_utils();
    var _codeGen = require_code_gen();
    var _codeGen2 = _interopRequireDefault(_codeGen);
    function Literal(value) {
      this.value = value;
    }
    function JavaScriptCompiler() {
    }
    JavaScriptCompiler.prototype = {
      // PUBLIC API: You can override these methods in a subclass to provide
      // alternative compiled forms for name lookup and buffering semantics
      nameLookup: function nameLookup(parent, name) {
        return this.internalNameLookup(parent, name);
      },
      depthedLookup: function depthedLookup(name) {
        return [this.aliasable("container.lookup"), "(depths, ", this.quotedString(name), ")"];
      },
      compilerInfo: function compilerInfo() {
        var revision = _base.COMPILER_REVISION, versions = _base.REVISION_CHANGES[revision];
        return [revision, versions];
      },
      appendToBuffer: function appendToBuffer(source, location, explicit) {
        if (!_utils.isArray(source)) {
          source = [source];
        }
        source = this.source.wrap(source, location);
        if (this.environment.isSimple) {
          return ["return ", source, ";"];
        } else if (explicit) {
          return ["buffer += ", source, ";"];
        } else {
          source.appendToBuffer = true;
          return source;
        }
      },
      initializeBuffer: function initializeBuffer() {
        return this.quotedString("");
      },
      // END PUBLIC API
      internalNameLookup: function internalNameLookup(parent, name) {
        this.lookupPropertyFunctionIsUsed = true;
        return ["lookupProperty(", parent, ",", this.quotedString(name), ")"];
      },
      lookupPropertyFunctionIsUsed: false,
      compile: function compile(environment, options, context, asObject) {
        this.environment = environment;
        this.options = options;
        this.stringParams = this.options.stringParams;
        this.trackIds = this.options.trackIds;
        this.precompile = !asObject;
        this.name = this.environment.name;
        this.isChild = !!context;
        this.context = context || {
          decorators: [],
          programs: [],
          environments: []
        };
        this.preamble();
        this.stackSlot = 0;
        this.stackVars = [];
        this.aliases = {};
        this.registers = { list: [] };
        this.hashes = [];
        this.compileStack = [];
        this.inlineStack = [];
        this.blockParams = [];
        this.compileChildren(environment, options);
        this.useDepths = this.useDepths || environment.useDepths || environment.useDecorators || this.options.compat;
        this.useBlockParams = this.useBlockParams || environment.useBlockParams;
        var opcodes = environment.opcodes, opcode = void 0, firstLoc = void 0, i = void 0, l = void 0;
        for (i = 0, l = opcodes.length; i < l; i++) {
          opcode = opcodes[i];
          this.source.currentLocation = opcode.loc;
          firstLoc = firstLoc || opcode.loc;
          this[opcode.opcode].apply(this, opcode.args);
        }
        this.source.currentLocation = firstLoc;
        this.pushSource("");
        if (this.stackSlot || this.inlineStack.length || this.compileStack.length) {
          throw new _exception2["default"]("Compile completed with content left on stack");
        }
        if (!this.decorators.isEmpty()) {
          this.useDecorators = true;
          this.decorators.prepend(["var decorators = container.decorators, ", this.lookupPropertyFunctionVarDeclaration(), ";\n"]);
          this.decorators.push("return fn;");
          if (asObject) {
            this.decorators = Function.apply(this, ["fn", "props", "container", "depth0", "data", "blockParams", "depths", this.decorators.merge()]);
          } else {
            this.decorators.prepend("function(fn, props, container, depth0, data, blockParams, depths) {\n");
            this.decorators.push("}\n");
            this.decorators = this.decorators.merge();
          }
        } else {
          this.decorators = void 0;
        }
        var fn = this.createFunctionContext(asObject);
        if (!this.isChild) {
          var ret = {
            compiler: this.compilerInfo(),
            main: fn
          };
          if (this.decorators) {
            ret.main_d = this.decorators;
            ret.useDecorators = true;
          }
          var _context = this.context;
          var programs = _context.programs;
          var decorators = _context.decorators;
          for (i = 0, l = programs.length; i < l; i++) {
            ret[i] = programs[i];
            if (decorators[i]) {
              ret[i + "_d"] = decorators[i];
              ret.useDecorators = true;
            }
          }
          if (this.environment.usePartial) {
            ret.usePartial = true;
          }
          if (this.options.data) {
            ret.useData = true;
          }
          if (this.useDepths) {
            ret.useDepths = true;
          }
          if (this.useBlockParams) {
            ret.useBlockParams = true;
          }
          if (this.options.compat) {
            ret.compat = true;
          }
          if (!asObject) {
            ret.compiler = JSON.stringify(ret.compiler);
            this.source.currentLocation = { start: { line: 1, column: 0 } };
            ret = this.objectLiteral(ret);
            if (options.srcName) {
              ret = ret.toStringWithSourceMap({ file: options.destName });
              ret.map = ret.map && ret.map.toString();
            } else {
              ret = ret.toString();
            }
          } else {
            ret.compilerOptions = this.options;
          }
          return ret;
        } else {
          return fn;
        }
      },
      preamble: function preamble() {
        this.lastContext = 0;
        this.source = new _codeGen2["default"](this.options.srcName);
        this.decorators = new _codeGen2["default"](this.options.srcName);
      },
      createFunctionContext: function createFunctionContext(asObject) {
        var _this = this;
        var varDeclarations = "";
        var locals = this.stackVars.concat(this.registers.list);
        if (locals.length > 0) {
          varDeclarations += ", " + locals.join(", ");
        }
        var aliasCount = 0;
        Object.keys(this.aliases).forEach(function(alias) {
          var node = _this.aliases[alias];
          if (node.children && node.referenceCount > 1) {
            varDeclarations += ", alias" + ++aliasCount + "=" + alias;
            node.children[0] = "alias" + aliasCount;
          }
        });
        if (this.lookupPropertyFunctionIsUsed) {
          varDeclarations += ", " + this.lookupPropertyFunctionVarDeclaration();
        }
        var params = ["container", "depth0", "helpers", "partials", "data"];
        if (this.useBlockParams || this.useDepths) {
          params.push("blockParams");
        }
        if (this.useDepths) {
          params.push("depths");
        }
        var source = this.mergeSource(varDeclarations);
        if (asObject) {
          params.push(source);
          return Function.apply(this, params);
        } else {
          return this.source.wrap(["function(", params.join(","), ") {\n  ", source, "}"]);
        }
      },
      mergeSource: function mergeSource(varDeclarations) {
        var isSimple = this.environment.isSimple, appendOnly = !this.forceBuffer, appendFirst = void 0, sourceSeen = void 0, bufferStart = void 0, bufferEnd = void 0;
        this.source.each(function(line) {
          if (line.appendToBuffer) {
            if (bufferStart) {
              line.prepend("  + ");
            } else {
              bufferStart = line;
            }
            bufferEnd = line;
          } else {
            if (bufferStart) {
              if (!sourceSeen) {
                appendFirst = true;
              } else {
                bufferStart.prepend("buffer += ");
              }
              bufferEnd.add(";");
              bufferStart = bufferEnd = void 0;
            }
            sourceSeen = true;
            if (!isSimple) {
              appendOnly = false;
            }
          }
        });
        if (appendOnly) {
          if (bufferStart) {
            bufferStart.prepend("return ");
            bufferEnd.add(";");
          } else if (!sourceSeen) {
            this.source.push('return "";');
          }
        } else {
          varDeclarations += ", buffer = " + (appendFirst ? "" : this.initializeBuffer());
          if (bufferStart) {
            bufferStart.prepend("return buffer + ");
            bufferEnd.add(";");
          } else {
            this.source.push("return buffer;");
          }
        }
        if (varDeclarations) {
          this.source.prepend("var " + varDeclarations.substring(2) + (appendFirst ? "" : ";\n"));
        }
        return this.source.merge();
      },
      lookupPropertyFunctionVarDeclaration: function lookupPropertyFunctionVarDeclaration() {
        return "\n      lookupProperty = container.lookupProperty || function(parent, propertyName) {\n        if (Object.prototype.hasOwnProperty.call(parent, propertyName)) {\n          return parent[propertyName];\n        }\n        return undefined\n    }\n    ".trim();
      },
      // [blockValue]
      //
      // On stack, before: hash, inverse, program, value
      // On stack, after: return value of blockHelperMissing
      //
      // The purpose of this opcode is to take a block of the form
      // `{{#this.foo}}...{{/this.foo}}`, resolve the value of `foo`, and
      // replace it on the stack with the result of properly
      // invoking blockHelperMissing.
      blockValue: function blockValue(name) {
        var blockHelperMissing = this.aliasable("container.hooks.blockHelperMissing"), params = [this.contextName(0)];
        this.setupHelperArgs(name, 0, params);
        var blockName = this.popStack();
        params.splice(1, 0, blockName);
        this.push(this.source.functionCall(blockHelperMissing, "call", params));
      },
      // [ambiguousBlockValue]
      //
      // On stack, before: hash, inverse, program, value
      // Compiler value, before: lastHelper=value of last found helper, if any
      // On stack, after, if no lastHelper: same as [blockValue]
      // On stack, after, if lastHelper: value
      ambiguousBlockValue: function ambiguousBlockValue() {
        var blockHelperMissing = this.aliasable("container.hooks.blockHelperMissing"), params = [this.contextName(0)];
        this.setupHelperArgs("", 0, params, true);
        this.flushInline();
        var current = this.topStack();
        params.splice(1, 0, current);
        this.pushSource(["if (!", this.lastHelper, ") { ", current, " = ", this.source.functionCall(blockHelperMissing, "call", params), "}"]);
      },
      // [appendContent]
      //
      // On stack, before: ...
      // On stack, after: ...
      //
      // Appends the string value of `content` to the current buffer
      appendContent: function appendContent(content) {
        if (this.pendingContent) {
          content = this.pendingContent + content;
        } else {
          this.pendingLocation = this.source.currentLocation;
        }
        this.pendingContent = content;
      },
      // [append]
      //
      // On stack, before: value, ...
      // On stack, after: ...
      //
      // Coerces `value` to a String and appends it to the current buffer.
      //
      // If `value` is truthy, or 0, it is coerced into a string and appended
      // Otherwise, the empty string is appended
      append: function append() {
        if (this.isInline()) {
          this.replaceStack(function(current) {
            return [" != null ? ", current, ' : ""'];
          });
          this.pushSource(this.appendToBuffer(this.popStack()));
        } else {
          var local = this.popStack();
          this.pushSource(["if (", local, " != null) { ", this.appendToBuffer(local, void 0, true), " }"]);
          if (this.environment.isSimple) {
            this.pushSource(["else { ", this.appendToBuffer("''", void 0, true), " }"]);
          }
        }
      },
      // [appendEscaped]
      //
      // On stack, before: value, ...
      // On stack, after: ...
      //
      // Escape `value` and append it to the buffer
      appendEscaped: function appendEscaped() {
        this.pushSource(this.appendToBuffer([this.aliasable("container.escapeExpression"), "(", this.popStack(), ")"]));
      },
      // [getContext]
      //
      // On stack, before: ...
      // On stack, after: ...
      // Compiler value, after: lastContext=depth
      //
      // Set the value of the `lastContext` compiler value to the depth
      getContext: function getContext(depth) {
        this.lastContext = depth;
      },
      // [pushContext]
      //
      // On stack, before: ...
      // On stack, after: currentContext, ...
      //
      // Pushes the value of the current context onto the stack.
      pushContext: function pushContext() {
        this.pushStackLiteral(this.contextName(this.lastContext));
      },
      // [lookupOnContext]
      //
      // On stack, before: ...
      // On stack, after: currentContext[name], ...
      //
      // Looks up the value of `name` on the current context and pushes
      // it onto the stack.
      lookupOnContext: function lookupOnContext(parts, falsy, strict, scoped) {
        var i = 0;
        if (!scoped && this.options.compat && !this.lastContext) {
          this.push(this.depthedLookup(parts[i++]));
        } else {
          this.pushContext();
        }
        this.resolvePath("context", parts, i, falsy, strict);
      },
      // [lookupBlockParam]
      //
      // On stack, before: ...
      // On stack, after: blockParam[name], ...
      //
      // Looks up the value of `parts` on the given block param and pushes
      // it onto the stack.
      lookupBlockParam: function lookupBlockParam(blockParamId, parts) {
        this.useBlockParams = true;
        this.push(["blockParams[", blockParamId[0], "][", blockParamId[1], "]"]);
        this.resolvePath("context", parts, 1);
      },
      // [lookupData]
      //
      // On stack, before: ...
      // On stack, after: data, ...
      //
      // Push the data lookup operator
      lookupData: function lookupData(depth, parts, strict) {
        if (!depth) {
          this.pushStackLiteral("data");
        } else {
          this.pushStackLiteral("container.data(data, " + depth + ")");
        }
        this.resolvePath("data", parts, 0, true, strict);
      },
      resolvePath: function resolvePath(type, parts, startPartIndex, falsy, strict) {
        var _this2 = this;
        if (this.options.strict || this.options.assumeObjects) {
          this.push(strictLookup(this.options.strict && strict, this, parts, startPartIndex, type));
          return;
        }
        var len = parts.length;
        var _loop = function(i2) {
          _this2.replaceStack(function(current) {
            var lookup = _this2.nameLookup(current, parts[i2], type);
            if (!falsy) {
              return [" != null ? ", lookup, " : ", current];
            } else {
              return [" && ", lookup];
            }
          });
        };
        for (var i = startPartIndex; i < len; i++) {
          _loop(i);
        }
      },
      // [resolvePossibleLambda]
      //
      // On stack, before: value, ...
      // On stack, after: resolved value, ...
      //
      // If the `value` is a lambda, replace it on the stack by
      // the return value of the lambda
      resolvePossibleLambda: function resolvePossibleLambda() {
        this.push([this.aliasable("container.lambda"), "(", this.popStack(), ", ", this.contextName(0), ")"]);
      },
      // [pushStringParam]
      //
      // On stack, before: ...
      // On stack, after: string, currentContext, ...
      //
      // This opcode is designed for use in string mode, which
      // provides the string value of a parameter along with its
      // depth rather than resolving it immediately.
      pushStringParam: function pushStringParam(string, type) {
        this.pushContext();
        this.pushString(type);
        if (type !== "SubExpression") {
          if (typeof string === "string") {
            this.pushString(string);
          } else {
            this.pushStackLiteral(string);
          }
        }
      },
      emptyHash: function emptyHash(omitEmpty) {
        if (this.trackIds) {
          this.push("{}");
        }
        if (this.stringParams) {
          this.push("{}");
          this.push("{}");
        }
        this.pushStackLiteral(omitEmpty ? "undefined" : "{}");
      },
      pushHash: function pushHash() {
        if (this.hash) {
          this.hashes.push(this.hash);
        }
        this.hash = { values: {}, types: [], contexts: [], ids: [] };
      },
      popHash: function popHash() {
        var hash = this.hash;
        this.hash = this.hashes.pop();
        if (this.trackIds) {
          this.push(this.objectLiteral(hash.ids));
        }
        if (this.stringParams) {
          this.push(this.objectLiteral(hash.contexts));
          this.push(this.objectLiteral(hash.types));
        }
        this.push(this.objectLiteral(hash.values));
      },
      // [pushString]
      //
      // On stack, before: ...
      // On stack, after: quotedString(string), ...
      //
      // Push a quoted version of `string` onto the stack
      pushString: function pushString(string) {
        this.pushStackLiteral(this.quotedString(string));
      },
      // [pushLiteral]
      //
      // On stack, before: ...
      // On stack, after: value, ...
      //
      // Pushes a value onto the stack. This operation prevents
      // the compiler from creating a temporary variable to hold
      // it.
      pushLiteral: function pushLiteral(value) {
        this.pushStackLiteral(value);
      },
      // [pushProgram]
      //
      // On stack, before: ...
      // On stack, after: program(guid), ...
      //
      // Push a program expression onto the stack. This takes
      // a compile-time guid and converts it into a runtime-accessible
      // expression.
      pushProgram: function pushProgram(guid) {
        if (guid != null) {
          this.pushStackLiteral(this.programExpression(guid));
        } else {
          this.pushStackLiteral(null);
        }
      },
      // [registerDecorator]
      //
      // On stack, before: hash, program, params..., ...
      // On stack, after: ...
      //
      // Pops off the decorator's parameters, invokes the decorator,
      // and inserts the decorator into the decorators list.
      registerDecorator: function registerDecorator(paramSize, name) {
        var foundDecorator = this.nameLookup("decorators", name, "decorator"), options = this.setupHelperArgs(name, paramSize);
        this.decorators.push(["var decorator = ", foundDecorator, ";"]);
        this.decorators.push(['if (typeof decorator !== "function") { throw new Error(', this.quotedString('Missing decorator: "' + name + '"'), "); }"]);
        this.decorators.push(["fn = ", this.decorators.functionCall("decorator", "", ["fn", "props", "container", options]), " || fn;"]);
      },
      // [invokeHelper]
      //
      // On stack, before: hash, inverse, program, params..., ...
      // On stack, after: result of helper invocation
      //
      // Pops off the helper's parameters, invokes the helper,
      // and pushes the helper's return value onto the stack.
      //
      // If the helper is not found, `helperMissing` is called.
      invokeHelper: function invokeHelper(paramSize, name, isSimple) {
        var nonHelper = this.popStack(), helper = this.setupHelper(paramSize, name);
        var possibleFunctionCalls = [];
        if (isSimple) {
          possibleFunctionCalls.push(helper.name);
        }
        possibleFunctionCalls.push(nonHelper);
        if (!this.options.strict) {
          possibleFunctionCalls.push(this.aliasable("container.hooks.helperMissing"));
        }
        var functionLookupCode = ["(", this.itemsSeparatedBy(possibleFunctionCalls, "||"), ")"];
        var functionCall = this.source.functionCall(functionLookupCode, "call", helper.callParams);
        this.push(functionCall);
      },
      itemsSeparatedBy: function itemsSeparatedBy(items, separator) {
        var result = [];
        result.push(items[0]);
        for (var i = 1; i < items.length; i++) {
          result.push(separator, items[i]);
        }
        return result;
      },
      // [invokeKnownHelper]
      //
      // On stack, before: hash, inverse, program, params..., ...
      // On stack, after: result of helper invocation
      //
      // This operation is used when the helper is known to exist,
      // so a `helperMissing` fallback is not required.
      invokeKnownHelper: function invokeKnownHelper(paramSize, name) {
        var helper = this.setupHelper(paramSize, name);
        this.push(this.source.functionCall(helper.name, "call", helper.callParams));
      },
      // [invokeAmbiguous]
      //
      // On stack, before: hash, inverse, program, params..., ...
      // On stack, after: result of disambiguation
      //
      // This operation is used when an expression like `{{foo}}`
      // is provided, but we don't know at compile-time whether it
      // is a helper or a path.
      //
      // This operation emits more code than the other options,
      // and can be avoided by passing the `knownHelpers` and
      // `knownHelpersOnly` flags at compile-time.
      invokeAmbiguous: function invokeAmbiguous(name, helperCall) {
        this.useRegister("helper");
        var nonHelper = this.popStack();
        this.emptyHash();
        var helper = this.setupHelper(0, name, helperCall);
        var helperName = this.lastHelper = this.nameLookup("helpers", name, "helper");
        var lookup = ["(", "(helper = ", helperName, " || ", nonHelper, ")"];
        if (!this.options.strict) {
          lookup[0] = "(helper = ";
          lookup.push(" != null ? helper : ", this.aliasable("container.hooks.helperMissing"));
        }
        this.push(["(", lookup, helper.paramsInit ? ["),(", helper.paramsInit] : [], "),", "(typeof helper === ", this.aliasable('"function"'), " ? ", this.source.functionCall("helper", "call", helper.callParams), " : helper))"]);
      },
      // [invokePartial]
      //
      // On stack, before: context, ...
      // On stack after: result of partial invocation
      //
      // This operation pops off a context, invokes a partial with that context,
      // and pushes the result of the invocation back.
      invokePartial: function invokePartial(isDynamic, name, indent) {
        var params = [], options = this.setupParams(name, 1, params);
        if (isDynamic) {
          name = this.popStack();
          delete options.name;
        }
        if (indent) {
          options.indent = this.quotedString(indent);
        }
        options.helpers = "helpers";
        options.partials = "partials";
        options.decorators = "container.decorators";
        if (!isDynamic) {
          params.unshift(this.nameLookup("partials", name, "partial"));
        } else {
          params.unshift(name);
        }
        if (this.options.compat) {
          options.depths = "depths";
        }
        options = this.objectLiteral(options);
        params.push(options);
        this.push(this.source.functionCall("container.invokePartial", "", params));
      },
      // [assignToHash]
      //
      // On stack, before: value, ..., hash, ...
      // On stack, after: ..., hash, ...
      //
      // Pops a value off the stack and assigns it to the current hash
      assignToHash: function assignToHash(key) {
        var value = this.popStack(), context = void 0, type = void 0, id = void 0;
        if (this.trackIds) {
          id = this.popStack();
        }
        if (this.stringParams) {
          type = this.popStack();
          context = this.popStack();
        }
        var hash = this.hash;
        if (context) {
          hash.contexts[key] = context;
        }
        if (type) {
          hash.types[key] = type;
        }
        if (id) {
          hash.ids[key] = id;
        }
        hash.values[key] = value;
      },
      pushId: function pushId(type, name, child) {
        if (type === "BlockParam") {
          this.pushStackLiteral("blockParams[" + name[0] + "].path[" + name[1] + "]" + (child ? " + " + this.quotedString("." + child) : ""));
        } else if (type === "PathExpression") {
          this.pushString(name);
        } else if (type === "SubExpression") {
          this.pushStackLiteral("true");
        } else {
          this.pushStackLiteral("null");
        }
      },
      // HELPERS
      compiler: JavaScriptCompiler,
      compileChildren: function compileChildren(environment, options) {
        var children = environment.children, child = void 0, compiler = void 0;
        for (var i = 0, l = children.length; i < l; i++) {
          child = children[i];
          compiler = new this.compiler();
          var existing = this.matchExistingProgram(child);
          if (existing == null) {
            var index = this.context.programs.push("") - 1;
            child.index = index;
            child.name = "program" + index;
            this.context.programs[index] = compiler.compile(child, options, this.context, !this.precompile);
            this.context.decorators[index] = compiler.decorators;
            this.context.environments[index] = child;
            this.useDepths = this.useDepths || compiler.useDepths;
            this.useBlockParams = this.useBlockParams || compiler.useBlockParams;
            child.useDepths = this.useDepths;
            child.useBlockParams = this.useBlockParams;
          } else {
            child.index = existing.index;
            child.name = "program" + existing.index;
            this.useDepths = this.useDepths || existing.useDepths;
            this.useBlockParams = this.useBlockParams || existing.useBlockParams;
          }
        }
      },
      matchExistingProgram: function matchExistingProgram(child) {
        for (var i = 0, len = this.context.environments.length; i < len; i++) {
          var environment = this.context.environments[i];
          if (environment && environment.equals(child)) {
            return environment;
          }
        }
      },
      programExpression: function programExpression(guid) {
        var child = this.environment.children[guid], programParams = [child.index, "data", child.blockParams];
        if (this.useBlockParams || this.useDepths) {
          programParams.push("blockParams");
        }
        if (this.useDepths) {
          programParams.push("depths");
        }
        return "container.program(" + programParams.join(", ") + ")";
      },
      useRegister: function useRegister(name) {
        if (!this.registers[name]) {
          this.registers[name] = true;
          this.registers.list.push(name);
        }
      },
      push: function push(expr) {
        if (!(expr instanceof Literal)) {
          expr = this.source.wrap(expr);
        }
        this.inlineStack.push(expr);
        return expr;
      },
      pushStackLiteral: function pushStackLiteral(item) {
        this.push(new Literal(item));
      },
      pushSource: function pushSource(source) {
        if (this.pendingContent) {
          this.source.push(this.appendToBuffer(this.source.quotedString(this.pendingContent), this.pendingLocation));
          this.pendingContent = void 0;
        }
        if (source) {
          this.source.push(source);
        }
      },
      replaceStack: function replaceStack(callback) {
        var prefix = ["("], stack = void 0, createdStack = void 0, usedLiteral = void 0;
        if (!this.isInline()) {
          throw new _exception2["default"]("replaceStack on non-inline");
        }
        var top = this.popStack(true);
        if (top instanceof Literal) {
          stack = [top.value];
          prefix = ["(", stack];
          usedLiteral = true;
        } else {
          createdStack = true;
          var _name = this.incrStack();
          prefix = ["((", this.push(_name), " = ", top, ")"];
          stack = this.topStack();
        }
        var item = callback.call(this, stack);
        if (!usedLiteral) {
          this.popStack();
        }
        if (createdStack) {
          this.stackSlot--;
        }
        this.push(prefix.concat(item, ")"));
      },
      incrStack: function incrStack() {
        this.stackSlot++;
        if (this.stackSlot > this.stackVars.length) {
          this.stackVars.push("stack" + this.stackSlot);
        }
        return this.topStackName();
      },
      topStackName: function topStackName() {
        return "stack" + this.stackSlot;
      },
      flushInline: function flushInline() {
        var inlineStack = this.inlineStack;
        this.inlineStack = [];
        for (var i = 0, len = inlineStack.length; i < len; i++) {
          var entry = inlineStack[i];
          if (entry instanceof Literal) {
            this.compileStack.push(entry);
          } else {
            var stack = this.incrStack();
            this.pushSource([stack, " = ", entry, ";"]);
            this.compileStack.push(stack);
          }
        }
      },
      isInline: function isInline() {
        return this.inlineStack.length;
      },
      popStack: function popStack(wrapped) {
        var inline = this.isInline(), item = (inline ? this.inlineStack : this.compileStack).pop();
        if (!wrapped && item instanceof Literal) {
          return item.value;
        } else {
          if (!inline) {
            if (!this.stackSlot) {
              throw new _exception2["default"]("Invalid stack pop");
            }
            this.stackSlot--;
          }
          return item;
        }
      },
      topStack: function topStack() {
        var stack = this.isInline() ? this.inlineStack : this.compileStack, item = stack[stack.length - 1];
        if (item instanceof Literal) {
          return item.value;
        } else {
          return item;
        }
      },
      contextName: function contextName(context) {
        if (this.useDepths && context) {
          return "depths[" + context + "]";
        } else {
          return "depth" + context;
        }
      },
      quotedString: function quotedString(str) {
        return this.source.quotedString(str);
      },
      objectLiteral: function objectLiteral(obj) {
        return this.source.objectLiteral(obj);
      },
      aliasable: function aliasable(name) {
        var ret = this.aliases[name];
        if (ret) {
          ret.referenceCount++;
          return ret;
        }
        ret = this.aliases[name] = this.source.wrap(name);
        ret.aliasable = true;
        ret.referenceCount = 1;
        return ret;
      },
      setupHelper: function setupHelper(paramSize, name, blockHelper) {
        var params = [], paramsInit = this.setupHelperArgs(name, paramSize, params, blockHelper);
        var foundHelper = this.nameLookup("helpers", name, "helper"), callContext = this.aliasable(this.contextName(0) + " != null ? " + this.contextName(0) + " : (container.nullContext || {})");
        return {
          params,
          paramsInit,
          name: foundHelper,
          callParams: [callContext].concat(params)
        };
      },
      setupParams: function setupParams(helper, paramSize, params) {
        var options = {}, contexts = [], types = [], ids = [], objectArgs = !params, param = void 0;
        if (objectArgs) {
          params = [];
        }
        options.name = this.quotedString(helper);
        options.hash = this.popStack();
        if (this.trackIds) {
          options.hashIds = this.popStack();
        }
        if (this.stringParams) {
          options.hashTypes = this.popStack();
          options.hashContexts = this.popStack();
        }
        var inverse = this.popStack(), program = this.popStack();
        if (program || inverse) {
          options.fn = program || "container.noop";
          options.inverse = inverse || "container.noop";
        }
        var i = paramSize;
        while (i--) {
          param = this.popStack();
          params[i] = param;
          if (this.trackIds) {
            ids[i] = this.popStack();
          }
          if (this.stringParams) {
            types[i] = this.popStack();
            contexts[i] = this.popStack();
          }
        }
        if (objectArgs) {
          options.args = this.source.generateArray(params);
        }
        if (this.trackIds) {
          options.ids = this.source.generateArray(ids);
        }
        if (this.stringParams) {
          options.types = this.source.generateArray(types);
          options.contexts = this.source.generateArray(contexts);
        }
        if (this.options.data) {
          options.data = "data";
        }
        if (this.useBlockParams) {
          options.blockParams = "blockParams";
        }
        return options;
      },
      setupHelperArgs: function setupHelperArgs(helper, paramSize, params, useRegister) {
        var options = this.setupParams(helper, paramSize, params);
        options.loc = locationLiteral(this);
        options = this.objectLiteral(options);
        if (useRegister) {
          this.useRegister("options");
          params.push("options");
          return ["options=", options];
        } else if (params) {
          params.push(options);
          return "";
        } else {
          return options;
        }
      }
    };
    (function() {
      var reservedWords = "break else new var case finally return void catch for switch while continue function this with default if throw delete in try do instanceof typeof abstract enum int short boolean export interface static byte extends long super char final native synchronized class float package throws const goto private transient debugger implements protected volatile double import public let yield await null true false".split(" ");
      var compilerWords = JavaScriptCompiler.RESERVED_WORDS = {};
      for (var i = 0, l = reservedWords.length; i < l; i++) {
        compilerWords[reservedWords[i]] = true;
      }
    })();
    JavaScriptCompiler.isValidJavaScriptVariableName = function(name) {
      return !JavaScriptCompiler.RESERVED_WORDS[name] && /^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(name);
    };
    function locationLiteral(compiler) {
      var loc = compiler.source.currentLocation;
      return loc ? _codeGen.safeJsonLiteral(loc) : "undefined";
    }
    function strictLookup(requireTerminal, compiler, parts, startPartIndex, type) {
      var stack = compiler.popStack(), len = parts.length;
      if (requireTerminal) {
        len--;
      }
      for (var i = startPartIndex; i < len; i++) {
        stack = compiler.nameLookup(stack, parts[i], type);
      }
      if (requireTerminal) {
        return [compiler.aliasable("container.strict"), "(", stack, ", ", compiler.quotedString(parts[len]), ", ", locationLiteral(compiler), " )"];
      } else {
        return stack;
      }
    }
    exports["default"] = JavaScriptCompiler;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars.js
var require_handlebars = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars.js"(exports, module) {
    "use strict";
    exports.__esModule = true;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _handlebarsRuntime = require_handlebars_runtime();
    var _handlebarsRuntime2 = _interopRequireDefault(_handlebarsRuntime);
    var _handlebarsCompilerAst = require_ast();
    var _handlebarsCompilerAst2 = _interopRequireDefault(_handlebarsCompilerAst);
    var _handlebarsCompilerBase = require_base2();
    var _handlebarsCompilerCompiler = require_compiler();
    var _handlebarsCompilerJavascriptCompiler = require_javascript_compiler();
    var _handlebarsCompilerJavascriptCompiler2 = _interopRequireDefault(_handlebarsCompilerJavascriptCompiler);
    var _handlebarsCompilerVisitor = require_visitor();
    var _handlebarsCompilerVisitor2 = _interopRequireDefault(_handlebarsCompilerVisitor);
    var _handlebarsNoConflict = require_no_conflict();
    var _handlebarsNoConflict2 = _interopRequireDefault(_handlebarsNoConflict);
    var _create = _handlebarsRuntime2["default"].create;
    function create() {
      var hb = _create();
      hb.compile = function(input, options) {
        return _handlebarsCompilerCompiler.compile(input, options, hb);
      };
      hb.precompile = function(input, options) {
        return _handlebarsCompilerCompiler.precompile(input, options, hb);
      };
      hb.AST = _handlebarsCompilerAst2["default"];
      hb.Compiler = _handlebarsCompilerCompiler.Compiler;
      hb.JavaScriptCompiler = _handlebarsCompilerJavascriptCompiler2["default"];
      hb.Parser = _handlebarsCompilerBase.parser;
      hb.parse = _handlebarsCompilerBase.parse;
      hb.parseWithoutProcessing = _handlebarsCompilerBase.parseWithoutProcessing;
      return hb;
    }
    var inst = create();
    inst.create = create;
    _handlebarsNoConflict2["default"](inst);
    inst.Visitor = _handlebarsCompilerVisitor2["default"];
    inst["default"] = inst;
    exports["default"] = inst;
    module.exports = exports["default"];
  }
});

// ../../node_modules/handlebars/dist/cjs/handlebars/compiler/printer.js
var require_printer = __commonJS({
  "../../node_modules/handlebars/dist/cjs/handlebars/compiler/printer.js"(exports) {
    "use strict";
    exports.__esModule = true;
    exports.print = print;
    exports.PrintVisitor = PrintVisitor;
    function _interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { "default": obj };
    }
    var _visitor = require_visitor();
    var _visitor2 = _interopRequireDefault(_visitor);
    function print(ast) {
      return new PrintVisitor().accept(ast);
    }
    function PrintVisitor() {
      this.padding = 0;
    }
    PrintVisitor.prototype = new _visitor2["default"]();
    PrintVisitor.prototype.pad = function(string) {
      var out = "";
      for (var i = 0, l = this.padding; i < l; i++) {
        out += "  ";
      }
      out += string + "\n";
      return out;
    };
    PrintVisitor.prototype.Program = function(program) {
      var out = "", body = program.body, i = void 0, l = void 0;
      if (program.blockParams) {
        var blockParams = "BLOCK PARAMS: [";
        for (i = 0, l = program.blockParams.length; i < l; i++) {
          blockParams += " " + program.blockParams[i];
        }
        blockParams += " ]";
        out += this.pad(blockParams);
      }
      for (i = 0, l = body.length; i < l; i++) {
        out += this.accept(body[i]);
      }
      this.padding--;
      return out;
    };
    PrintVisitor.prototype.MustacheStatement = function(mustache) {
      return this.pad("{{ " + this.SubExpression(mustache) + " }}");
    };
    PrintVisitor.prototype.Decorator = function(mustache) {
      return this.pad("{{ DIRECTIVE " + this.SubExpression(mustache) + " }}");
    };
    PrintVisitor.prototype.BlockStatement = PrintVisitor.prototype.DecoratorBlock = function(block) {
      var out = "";
      out += this.pad((block.type === "DecoratorBlock" ? "DIRECTIVE " : "") + "BLOCK:");
      this.padding++;
      out += this.pad(this.SubExpression(block));
      if (block.program) {
        out += this.pad("PROGRAM:");
        this.padding++;
        out += this.accept(block.program);
        this.padding--;
      }
      if (block.inverse) {
        if (block.program) {
          this.padding++;
        }
        out += this.pad("{{^}}");
        this.padding++;
        out += this.accept(block.inverse);
        this.padding--;
        if (block.program) {
          this.padding--;
        }
      }
      this.padding--;
      return out;
    };
    PrintVisitor.prototype.PartialStatement = function(partial) {
      var content = "PARTIAL:" + partial.name.original;
      if (partial.params[0]) {
        content += " " + this.accept(partial.params[0]);
      }
      if (partial.hash) {
        content += " " + this.accept(partial.hash);
      }
      return this.pad("{{> " + content + " }}");
    };
    PrintVisitor.prototype.PartialBlockStatement = function(partial) {
      var content = "PARTIAL BLOCK:" + partial.name.original;
      if (partial.params[0]) {
        content += " " + this.accept(partial.params[0]);
      }
      if (partial.hash) {
        content += " " + this.accept(partial.hash);
      }
      content += " " + this.pad("PROGRAM:");
      this.padding++;
      content += this.accept(partial.program);
      this.padding--;
      return this.pad("{{> " + content + " }}");
    };
    PrintVisitor.prototype.ContentStatement = function(content) {
      return this.pad("CONTENT[ '" + content.value + "' ]");
    };
    PrintVisitor.prototype.CommentStatement = function(comment) {
      return this.pad("{{! '" + comment.value + "' }}");
    };
    PrintVisitor.prototype.SubExpression = function(sexpr) {
      var params = sexpr.params, paramStrings = [], hash = void 0;
      for (var i = 0, l = params.length; i < l; i++) {
        paramStrings.push(this.accept(params[i]));
      }
      params = "[" + paramStrings.join(", ") + "]";
      hash = sexpr.hash ? " " + this.accept(sexpr.hash) : "";
      return this.accept(sexpr.path) + " " + params + hash;
    };
    PrintVisitor.prototype.PathExpression = function(id) {
      var path3 = id.parts.join("/");
      return (id.data ? "@" : "") + "PATH:" + path3;
    };
    PrintVisitor.prototype.StringLiteral = function(string) {
      return '"' + string.value + '"';
    };
    PrintVisitor.prototype.NumberLiteral = function(number) {
      return "NUMBER{" + number.value + "}";
    };
    PrintVisitor.prototype.BooleanLiteral = function(bool) {
      return "BOOLEAN{" + bool.value + "}";
    };
    PrintVisitor.prototype.UndefinedLiteral = function() {
      return "UNDEFINED";
    };
    PrintVisitor.prototype.NullLiteral = function() {
      return "NULL";
    };
    PrintVisitor.prototype.Hash = function(hash) {
      var pairs = hash.pairs, joinedPairs = [];
      for (var i = 0, l = pairs.length; i < l; i++) {
        joinedPairs.push(this.accept(pairs[i]));
      }
      return "HASH{" + joinedPairs.join(", ") + "}";
    };
    PrintVisitor.prototype.HashPair = function(pair) {
      return pair.key + "=" + this.accept(pair.value);
    };
  }
});

// ../../node_modules/handlebars/lib/index.js
var require_lib = __commonJS({
  "../../node_modules/handlebars/lib/index.js"(exports, module) {
    var handlebars = require_handlebars()["default"];
    var printer = require_printer();
    handlebars.PrintVisitor = printer.PrintVisitor;
    handlebars.print = printer.print;
    module.exports = handlebars;
    function extension(module2, filename) {
      var fs3 = __require("fs");
      var templateString = fs3.readFileSync(filename, "utf8");
      module2.exports = handlebars.compile(templateString);
    }
    if (typeof __require !== "undefined" && __require.extensions) {
      __require.extensions[".handlebars"] = extension;
      __require.extensions[".hbs"] = extension;
    }
  }
});

// src/index.ts
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs2 from "node:fs";
import http from "node:http";
import os from "node:os";
import path2 from "node:path";

// ../../packages/faq-engine/dist/index.js
var import_handlebars = __toESM(require_lib(), 1);
import fs from "node:fs";
import path from "node:path";

// ../../packages/faq-engine/dist/fixtures.js
function baseContext(themeKey, releaseNo) {
  return {
    themeKey,
    releaseNo,
    site: {
      id: "22222222-2222-4222-8222-222222222299",
      siteKey: "sk_demo_zhiyun_01",
      name: "\u667A\u4E91\u79D1\u6280\u5B98\u7F51",
      shortName: "\u667A\u4E91\u5B98\u7F51",
      portalTitle: "\u667A\u4E91\u79D1\u6280 \xB7 \u5E2E\u52A9\u4E2D\u5FC3",
      portalSubtitle: "\u57FA\u4E8E\u6743\u5A01\u77E5\u8BC6\u5E93\u4E0E\u771F\u5B9E\u5BA2\u6237\u95EE\u7B54\u6301\u7EED\u8FDB\u5316\u7684\u5B98\u65B9 FAQ \u6587\u6863\u4E2D\u5FC3",
      themeColor: "#0F62FE",
      logoUrl: "",
      faviconUrl: "",
      homeUrl: "https://www.example.com",
      footerText: "\xA9 2026 \u667A\u4E91\u79D1\u6280 \xB7 \u7531 \u730E\u770BAgent\u5BA2\u670D\u7CFB\u7EDF\uFF08AIChat\uFF09\u81EA\u8FDB\u5316 FAQ \u5F15\u64CE\u9A71\u52A8",
      headerLinks: [
        { label: "\u4EA7\u54C1\u5B98\u7F51", url: "https://www.example.com", external: true },
        { label: "\u66F4\u65B0\u65E5\u5FD7", url: "https://www.example.com/changelog", external: true }
      ],
      embedWidget: true,
      isGlobalHub: false,
      isCustomDomain: true,
      primaryDomain: "help.example.com"
    },
    paths: {
      mode: "custom_domain",
      basePath: "",
      home: "/",
      list: "/list",
      sitemap: "/sitemap.xml",
      assetBase: `/faq-assets/${themeKey}`,
      assetVersion: releaseNo,
      feedbackApiBase: "/api/v1/public/faqs",
      widgetScriptUrl: "/widget/omnidesk.js"
    },
    customCss: "",
    nowYear: 2026
  };
}
var sampleCards = [
  {
    id: "faq-1",
    slug: "spa-route-context-tracking",
    url: "/p/spa-route-context-tracking",
    question: "React / Next.js \u5355\u9875\u5E94\u7528\u63A5\u5165\u5BA2\u670D Widget \u540E\uFF0C\u5207\u6362\u8DEF\u7531\u4E0A\u4E0B\u6587\u4F1A\u81EA\u52A8\u540C\u6B65\u5417\uFF1F",
    summary: "\u652F\u6301\u81EA\u52A8\u540C\u6B65\u3002\u5F00\u542F SPA \u8DEF\u7531\u81EA\u52A8\u76D1\u542C\u540E\u81EA\u52A8\u8FFD\u8E2A pushState \u4E0E popstate \u4E8B\u4EF6\uFF0C\u4E5F\u53EF\u901A\u8FC7 window.OmniDesk.setContext \u4F20\u5165\u4E1A\u52A1\u5C5E\u6027\u3002",
    category: "\u6280\u672F\u63A5\u5165",
    categoryUrl: "/category/%E6%8A%80%E6%9C%AF%E6%8E%A5%E5%85%A5",
    keywords: ["SPA \u8DEF\u7531", "Next.js", "Widget \u63A5\u5165"],
    siteName: "\u667A\u4E91\u79D1\u6280\u5B98\u7F51",
    siteShortName: "\u667A\u4E91\u5B98\u7F51",
    siteKey: "sk_demo_zhiyun_01",
    version: 2,
    pageViews: 326,
    questionHitCount: 18,
    helpfulYes: 42,
    helpfulNo: 1,
    updatedAt: "2026-12-10T08:00:00.000Z",
    updatedDate: "2026-12-10"
  },
  {
    id: "faq-2",
    slug: "private-deployment-pricing",
    url: "/p/private-deployment-pricing",
    question: "\u591A\u54C1\u724C\u5B98\u7F51\u80FD\u5426\u7EDF\u4E00\u540E\u53F0\u7BA1\u7406 AI \u5BA2\u670D\u5E76\u652F\u6301\u79C1\u6709\u5316\u90E8\u7F72\uFF1F",
    summary: "\u652F\u6301\u5355\u540E\u53F0\u7BA1\u7406\u65E0\u9650\u591A\u54C1\u724C\u767D\u6807\u7AD9\u70B9\u4E0E\u72EC\u7ACB FAQ \u57DF\u540D\uFF0C\u5E76\u63D0\u4F9B Docker Compose / Kubernetes \u79C1\u6709\u5316\u4EA4\u4ED8\u65B9\u6848\u3002",
    category: "\u4EF7\u683C\u65B9\u6848",
    categoryUrl: "/category/%E4%BB%B7%E6%A0%BC%E6%96%B9%E6%A1%88",
    keywords: ["\u79C1\u6709\u5316\u90E8\u7F72", "\u591A\u7AD9\u70B9\u767D\u6807", "\u4F01\u4E1A\u7248"],
    siteName: "\u667A\u4E91\u79D1\u6280\u5B98\u7F51",
    siteShortName: "\u667A\u4E91\u5B98\u7F51",
    siteKey: "sk_demo_zhiyun_01",
    version: 3,
    pageViews: 512,
    questionHitCount: 25,
    helpfulYes: 63,
    helpfulNo: 2,
    updatedAt: "2026-12-11T09:30:00.000Z",
    updatedDate: "2026-12-11"
  }
];
function buildSmokeFixtures(themeKey = "default", releaseNo = "PREVIEW-000") {
  const base = baseContext(themeKey, releaseNo);
  const home = {
    ...base,
    pageType: "home",
    seo: {
      title: "\u667A\u4E91\u79D1\u6280 \xB7 \u5E2E\u52A9\u4E2D\u5FC3",
      description: "\u667A\u4E91\u79D1\u6280\u5B98\u65B9\u5E38\u89C1\u95EE\u9898\u4E0E\u64CD\u4F5C\u6307\u5357",
      keywords: ["\u79C1\u6709\u5316\u90E8\u7F72", "SPA \u8DEF\u7531", "\u591A\u7AD9\u70B9\u767D\u6807"],
      canonicalUrl: "https://help.example.com/",
      robots: "index,follow",
      ogType: "website",
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: sampleCards.map((c) => ({
            "@type": "Question",
            name: c.question,
            acceptedAnswer: { "@type": "Answer", text: c.summary }
          }))
        }
      ]
    },
    home: {
      totalFaqs: 24,
      totalCategories: 4,
      hotKeywords: [
        { keyword: "\u79C1\u6709\u5316\u90E8\u7F72", count: 18, url: "/tag/%E7%A7%81%E6%9C%89%E5%8C%96%E9%83%A8%E7%BD%B2" },
        { keyword: "SPA \u8DEF\u7531", count: 15, url: "/tag/SPA%20%E8%B7%AF%E7%94%B1" },
        { keyword: "\u72EC\u7ACB\u57DF\u540D", count: 12, url: "/tag/%E7%8B%AC%E7%AB%8B%E5%9F%9F%E5%90%8D" }
      ],
      categories: [
        { name: "\u6280\u672F\u63A5\u5165", count: 9, url: "/category/%E6%8A%80%E6%9C%AF%E6%8E%A5%E5%85%A5" },
        { name: "\u4EF7\u683C\u65B9\u6848", count: 6, url: "/category/%E4%BB%B7%E6%A0%BC%E6%96%B9%E6%A1%88" },
        { name: "\u552E\u540E\u653F\u7B56", count: 5, url: "/category/%E5%94%AE%E5%90%8E%E6%94%BF%E7%AD%96" },
        { name: "\u5E38\u89C1\u95EE\u9898", count: 4, url: "/category/%E5%B8%B8%E8%A7%81%E9%97%AE%E9%A2%98" }
      ],
      featuredFaqs: sampleCards,
      recentFaqs: [...sampleCards].reverse()
    }
  };
  const list = {
    ...base,
    pageType: "list",
    seo: {
      title: "\u5168\u90E8\u5E38\u89C1\u95EE\u9898 - \u667A\u4E91\u79D1\u6280 \xB7 \u5E2E\u52A9\u4E2D\u5FC3",
      description: "\u6309\u5206\u7C7B\u4E0E\u5173\u952E\u8BCD\u6D4F\u89C8\u5168\u90E8\u516C\u5F00 FAQ \u6587\u6863",
      keywords: ["FAQ", "\u5E2E\u52A9\u4E2D\u5FC3"],
      canonicalUrl: "https://help.example.com/list",
      robots: "index,follow",
      ogType: "website",
      jsonLd: [],
      prevUrl: null,
      nextUrl: "/list?page=2"
    },
    list: {
      query: "",
      activeCategory: "",
      activeTag: "",
      sort: "hot",
      sortUrls: {
        hot: "/list?sort=hot",
        newest: "/list?sort=newest",
        helpful: "/list?sort=helpful"
      },
      total: 24,
      categories: home.home.categories,
      popularTags: home.home.hotKeywords,
      items: sampleCards,
      pagination: {
        page: 1,
        pageSize: 12,
        total: 24,
        totalPages: 2,
        hasPrev: false,
        hasNext: true,
        prevUrl: null,
        nextUrl: "/list?page=2",
        pages: [
          { number: 1, url: "/list?page=1", active: true },
          { number: 2, url: "/list?page=2", active: false }
        ]
      }
    }
  };
  const detail = {
    ...base,
    pageType: "detail",
    seo: {
      title: `${sampleCards[0].question} - \u667A\u4E91\u79D1\u6280 \xB7 \u5E2E\u52A9\u4E2D\u5FC3`,
      description: sampleCards[0].summary,
      keywords: sampleCards[0].keywords,
      canonicalUrl: "https://help.example.com/p/spa-route-context-tracking",
      robots: "index,follow",
      ogType: "article",
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: [
            {
              "@type": "Question",
              name: sampleCards[0].question,
              acceptedAnswer: { "@type": "Answer", text: sampleCards[0].summary }
            }
          ]
        }
      ]
    },
    detail: {
      id: sampleCards[0].id,
      slug: sampleCards[0].slug,
      question: sampleCards[0].question,
      summary: sampleCards[0].summary,
      answerHtml: '<h2 id="sec-1">\u6838\u5FC3\u7ED3\u8BBA</h2><p>\u5F00\u542F SPA \u8DEF\u7531\u81EA\u52A8\u76D1\u542C\u5373\u53EF\u81EA\u52A8\u540C\u6B65\u4E0A\u4E0B\u6587\u3002</p><h2 id="sec-2">\u4EE3\u7801\u793A\u4F8B</h2><pre data-lang="javascript"><code>window.OmniDesk?.setContext({ page: "pricing" });</code></pre>',
      category: sampleCards[0].category,
      categoryUrl: sampleCards[0].categoryUrl,
      keywords: sampleCards[0].keywords.map((k) => ({
        keyword: k,
        url: `/tag/${encodeURIComponent(k)}`
      })),
      siteName: sampleCards[0].siteName,
      version: 2,
      pageViews: 326,
      sourceConversationCount: 5,
      helpfulYes: 42,
      helpfulNo: 1,
      updatedAt: sampleCards[0].updatedAt,
      updatedDate: sampleCards[0].updatedDate,
      toc: [
        { id: "sec-1", level: 2, text: "\u6838\u5FC3\u7ED3\u8BBA" },
        { id: "sec-2", level: 2, text: "\u4EE3\u7801\u793A\u4F8B" }
      ],
      relatedFaqs: [sampleCards[1]],
      prevFaq: null,
      nextFaq: {
        slug: sampleCards[1].slug,
        question: sampleCards[1].question,
        url: sampleCards[1].url
      }
    }
  };
  const unavailable = {
    ...base,
    pageType: "unavailable",
    seo: {
      title: "\u5E2E\u52A9\u4E2D\u5FC3\u6682\u672A\u5F00\u653E - \u667A\u4E91\u79D1\u6280",
      description: "\u5F53\u524D\u5E2E\u52A9\u4E2D\u5FC3\u6B63\u5728\u7EF4\u62A4\u6216\u6682\u672A\u5BF9\u5916\u5F00\u653E",
      keywords: [],
      canonicalUrl: "https://help.example.com/",
      robots: "noindex,nofollow",
      ogType: "website",
      jsonLd: []
    },
    unavailable: {
      headline: "\u5E2E\u52A9\u4E2D\u5FC3\u6682\u672A\u5F00\u653E",
      message: "\u5F53\u524D\u7AD9\u70B9\u6B63\u5728\u5347\u7EA7\u6216\u6682\u672A\u542F\u7528\u5728\u7EBF FAQ \u5E2E\u52A9\u4E2D\u5FC3\uFF0C\u8BF7\u8FD4\u56DE\u5B98\u7F51\u6216\u8054\u7CFB\u5728\u7EBF\u987E\u95EE\u83B7\u53D6\u652F\u6301\u3002",
      homeUrl: "https://www.example.com",
      homeLabel: "\u8FD4\u56DE\u5B98\u7F51"
    }
  };
  return { home, list, detail, unavailable };
}

// ../../packages/faq-engine/dist/index.js
var THEME_KEY_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
var REQUIRED_THEME_FILES = [
  "theme.json",
  "layout.hbs",
  "home.hbs",
  "list.hbs",
  "detail.hbs",
  "unavailable.hbs"
];
var ALLOWED_THEME_EXTS = /* @__PURE__ */ new Set([
  ".hbs",
  ".css",
  ".js",
  ".mjs",
  ".json",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".txt",
  ".map"
]);
function isValidThemeKey(key) {
  return THEME_KEY_RE.test(key);
}
function sanitizeCustomCss(raw) {
  const input = String(raw || "").trim();
  if (!input)
    return "";
  const sliced = input.slice(0, 2e4);
  return sliced.replace(/<\/\s*style/gi, "/* blocked */").replace(/<\s*script/gi, "/* blocked */").replace(/@import\b/gi, "/* blocked-import */").replace(/expression\s*\(/gi, "/* blocked-expr */(").replace(/javascript\s*:/gi, "/* blocked-js */:");
}
function sanitizeHexColor(raw, fallback = "#0F62FE") {
  const val = String(raw || "").trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(val) ? val : fallback;
}
function sanitizeHttpUrl(raw) {
  const val = String(raw || "").trim();
  if (!val)
    return "";
  if (val.startsWith("/") && !val.startsWith("//"))
    return val;
  if (/^https?:\/\//i.test(val))
    return val;
  return "";
}
function buildUrlHelper(basePath, suffix) {
  const cleanBase = basePath.replace(/\/+$/, "");
  const cleanSuffix = suffix.startsWith("/") ? suffix : `/${suffix}`;
  if (!cleanBase)
    return cleanSuffix;
  if (cleanSuffix === "/")
    return cleanBase;
  return `${cleanBase}${cleanSuffix}`;
}
function createSafeHandlebars() {
  const hbs = import_handlebars.default.create();
  hbs.registerHelper("eq", (a, b) => a === b);
  hbs.registerHelper("ne", (a, b) => a !== b);
  hbs.registerHelper("gt", (a, b) => Number(a) > Number(b));
  hbs.registerHelper("gte", (a, b) => Number(a) >= Number(b));
  hbs.registerHelper("lt", (a, b) => Number(a) < Number(b));
  hbs.registerHelper("and", (...args) => args.slice(0, -1).every(Boolean));
  hbs.registerHelper("or", (...args) => args.slice(0, -1).some(Boolean));
  hbs.registerHelper("not", (a) => !a);
  hbs.registerHelper("len", (v) => {
    if (Array.isArray(v) || typeof v === "string")
      return v.length;
    return 0;
  });
  hbs.registerHelper("urlencode", (v) => encodeURIComponent(String(v ?? "")));
  hbs.registerHelper("join", (arr, sep) => Array.isArray(arr) ? arr.join(typeof sep === "string" ? sep : ", ") : "");
  hbs.registerHelper("excerpt", (text, maxLen) => {
    const s = String(text ?? "").trim();
    const n = typeof maxLen === "number" && maxLen > 10 ? maxLen : 120;
    return s.length > n ? `${s.slice(0, n)}\u2026` : s;
  });
  hbs.registerHelper("formatDate", (iso) => {
    const raw = String(iso ?? "").trim();
    if (!raw)
      return "";
    const d = new Date(raw);
    if (Number.isNaN(d.getTime()))
      return raw.slice(0, 10);
    return d.toISOString().slice(0, 10);
  });
  hbs.registerHelper("safeUrl", (raw) => sanitizeHttpUrl(String(raw ?? "")) || "#");
  hbs.registerHelper("safeColor", (raw) => sanitizeHexColor(String(raw ?? "")));
  hbs.registerHelper("jsonLd", (obj) => {
    if (!obj)
      return "";
    const json = JSON.stringify(obj).replace(/</g, "\\u003c");
    return new import_handlebars.default.SafeString(`<script type="application/ld+json">${json}</script>`);
  });
  hbs.registerHelper("assetUrl", function(relFile, options) {
    const root = options?.data?.root || {};
    const assetBase = (root.paths?.assetBase || "/faq-assets/default").replace(/\/+$/, "");
    const ver = root.paths?.assetVersion || "1";
    const cleanFile = String(relFile ?? "").replace(/^\/+/, "");
    return `${assetBase}/${cleanFile}?v=${encodeURIComponent(ver)}`;
  });
  hbs.registerHelper("homeUrl", function(options) {
    const root = options?.data?.root || {};
    return root.paths?.home || "/";
  });
  hbs.registerHelper("listUrl", function(options) {
    const root = options?.data?.root || {};
    return root.paths?.list || "/list";
  });
  hbs.registerHelper("sitemapUrl", function(options) {
    const root = options?.data?.root || {};
    return root.paths?.sitemap || "/sitemap.xml";
  });
  hbs.registerHelper("detailUrl", function(slug, options) {
    const root = options?.data?.root || {};
    const basePath = root.paths?.basePath ?? "";
    return buildUrlHelper(basePath, `/p/${encodeURIComponent(String(slug ?? ""))}`);
  });
  hbs.registerHelper("categoryUrl", function(category, options) {
    const root = options?.data?.root || {};
    const basePath = root.paths?.basePath ?? "";
    return buildUrlHelper(basePath, `/category/${encodeURIComponent(String(category ?? ""))}`);
  });
  hbs.registerHelper("tagUrl", function(keyword, options) {
    const root = options?.data?.root || {};
    const basePath = root.paths?.basePath ?? "";
    return buildUrlHelper(basePath, `/tag/${encodeURIComponent(String(keyword ?? ""))}`);
  });
  return hbs;
}
var RUNTIME_OPTIONS = {
  allowProtoPropertiesByDefault: false,
  allowProtoMethodsByDefault: false
};
function compileThemeFromDir(themeDir) {
  const manifestPath = path.join(themeDir, "theme.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`\u4E3B\u9898\u76EE\u5F55\u7F3A\u5C11 theme.json: ${themeDir}`);
  }
  const manifestRaw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const manifest = {
    themeKey: String(manifestRaw.themeKey || "default"),
    name: String(manifestRaw.name || "AIChat FAQ Theme"),
    version: String(manifestRaw.version || "1.0.0"),
    description: manifestRaw.description ? String(manifestRaw.description) : "",
    author: manifestRaw.author ? String(manifestRaw.author) : "",
    supportedPages: Array.isArray(manifestRaw.supportedPages) ? manifestRaw.supportedPages : ["home", "list", "detail", "unavailable"],
    designTokens: manifestRaw.designTokens && typeof manifestRaw.designTokens === "object" ? manifestRaw.designTokens : {}
  };
  const hbs = createSafeHandlebars();
  const partialsDir = path.join(themeDir, "partials");
  if (fs.existsSync(partialsDir) && fs.statSync(partialsDir).isDirectory()) {
    for (const entry of fs.readdirSync(partialsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".hbs")) {
        const partialName = entry.name.slice(0, -4);
        const content = fs.readFileSync(path.join(partialsDir, entry.name), "utf8");
        hbs.registerPartial(partialName, content);
      }
    }
  }
  const readTpl = (file) => {
    const full = path.join(themeDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`\u4E3B\u9898\u7F3A\u5C11\u5FC5\u9700\u6A21\u677F\u6587\u4EF6: ${file}`);
    }
    return hbs.compile(fs.readFileSync(full, "utf8"), { strict: false });
  };
  return {
    themeDir,
    manifest,
    hbs,
    layout: readTpl("layout.hbs"),
    pages: {
      home: readTpl("home.hbs"),
      list: readTpl("list.hbs"),
      detail: readTpl("detail.hbs"),
      unavailable: readTpl("unavailable.hbs")
    }
  };
}
function renderThemePage(bundle, context) {
  const safeCtx = {
    ...context,
    customCss: sanitizeCustomCss(context.customCss),
    site: {
      ...context.site,
      themeColor: sanitizeHexColor(context.site.themeColor)
    }
  };
  const pageRenderer = bundle.pages[safeCtx.pageType];
  if (!pageRenderer) {
    throw new Error(`Unsupported FAQ portal page type: ${safeCtx.pageType}`);
  }
  const body = pageRenderer(safeCtx, RUNTIME_OPTIONS);
  return bundle.layout({ ...safeCtx, body }, RUNTIME_OPTIONS);
}
function validateFaqThemeDir(themeDir, expectedThemeKey) {
  const errors = [];
  const warnings = [];
  let manifest = null;
  const checkedPages = [];
  if (!fs.existsSync(themeDir) || !fs.statSync(themeDir).isDirectory()) {
    return {
      ok: false,
      errors: [`\u4E3B\u9898\u76EE\u5F55\u4E0D\u5B58\u5728: ${themeDir}`],
      warnings,
      manifest: null,
      checkedPages
    };
  }
  for (const reqFile of REQUIRED_THEME_FILES) {
    if (!fs.existsSync(path.join(themeDir, reqFile))) {
      errors.push(`\u7F3A\u5C11\u5FC5\u9700\u6587\u4EF6: ${reqFile}`);
    }
  }
  const IGNORED_NAMES = /* @__PURE__ */ new Set([".DS_Store", "Thumbs.db", ".git", "release-meta.json"]);
  const walkCheck = (relDir) => {
    const absDir = relDir ? path.join(themeDir, relDir) : themeDir;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (IGNORED_NAMES.has(entry.name) || entry.name.startsWith("._"))
        continue;
      const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        errors.push(`\u7981\u6B62\u4E3B\u9898\u5305\u5305\u542B\u7B26\u53F7\u94FE\u63A5: ${relPath}`);
        continue;
      }
      if (entry.isDirectory()) {
        walkCheck(relPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALLOWED_THEME_EXTS.has(ext)) {
          errors.push(`\u4E0D\u5141\u8BB8\u7684\u6587\u4EF6\u540E\u7F00 (${ext || "\u65E0\u540E\u7F00"}): ${relPath}`);
        }
      }
    }
  };
  walkCheck("");
  if (errors.length > 0) {
    return { ok: false, errors, warnings, manifest, checkedPages };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(themeDir, "theme.json"), "utf8"));
    if (!parsed.name || typeof parsed.name !== "string") {
      errors.push("theme.json \u7F3A\u5C11\u6709\u6548\u7684 name \u5B57\u6BB5");
    }
    if (parsed.themeKey && !isValidThemeKey(String(parsed.themeKey))) {
      errors.push(`theme.json \u4E2D themeKey \u683C\u5F0F\u975E\u6CD5: ${parsed.themeKey}`);
    }
    if (expectedThemeKey && parsed.themeKey && parsed.themeKey !== expectedThemeKey) {
      warnings.push(`theme.json \u7684 themeKey(${parsed.themeKey}) \u4E0E\u53D1\u5E03\u76EE\u6807(${expectedThemeKey})\u4E0D\u540C\uFF0C\u7EBF\u4E0A\u5C06\u4EE5\u53D1\u5E03\u76EE\u6807\u4E3A\u51C6`);
    }
  } catch (err) {
    errors.push(`theme.json \u89E3\u6790\u5931\u8D25: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, warnings, manifest, checkedPages };
  }
  let compiled;
  try {
    compiled = compileThemeFromDir(themeDir);
    manifest = compiled.manifest;
  } catch (err) {
    errors.push(`\u6A21\u677F\u9884\u7F16\u8BD1\u5931\u8D25: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, warnings, manifest, checkedPages };
  }
  const fixtures = buildSmokeFixtures(expectedThemeKey || manifest.themeKey || "default", "DRYRUN-000");
  const pageList = ["home", "list", "detail", "unavailable"];
  for (const pageType of pageList) {
    try {
      const html = renderThemePage(compiled, fixtures[pageType]);
      if (!html || html.trim().length < 80) {
        errors.push(`\u9875\u9762 ${pageType}.hbs \u8BD5\u6E32\u67D3\u8F93\u51FA\u4E3A\u7A7A\u6216\u8FC7\u77ED`);
        continue;
      }
      if (!/<title[\s>]/i.test(html)) {
        errors.push(`\u9875\u9762 ${pageType} \u7F3A\u5C11 <title> \u6807\u7B7E\uFF08\u8BF7\u5728 layout.hbs \u4FDD\u7559 SEO \u6807\u9898\uFF09`);
      }
      if (pageType === "detail") {
        if (!html.includes('rel="canonical"') && !html.includes("rel='canonical'")) {
          warnings.push('detail \u9875\u9762\u672A\u68C0\u6D4B\u5230 rel="canonical" \u94FE\u63A5\uFF0C\u5EFA\u8BAE\u4FDD\u7559\u4EE5\u4FDD\u969C SEO \u6536\u5F55');
        }
        if (!html.includes(fixtures.detail.detail.question)) {
          errors.push("detail.hbs \u8BD5\u6E32\u67D3\u672A\u8F93\u51FA FAQ \u95EE\u9898\u6807\u9898\uFF08detail.question\uFF09");
        }
      }
      if (pageType === "home" && !html.includes(fixtures.home.site.portalTitle)) {
        warnings.push("home.hbs \u8BD5\u6E32\u67D3\u672A\u5C55\u793A site.portalTitle");
      }
      checkedPages.push(pageType);
    } catch (err) {
      errors.push(`\u9875\u9762 ${pageType}.hbs \u8BD5\u6E32\u67D3\u62A5\u9519: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    manifest,
    checkedPages
  };
}

// src/index.ts
var CLI_VERSION = "1.4.0";
var CRED_DIR = path2.join(os.homedir(), ".omnidesk");
var CRED_FILE = path2.join(CRED_DIR, "credentials.json");
var ALLOWED_SOURCE_TOP_ENTRIES = [
  "package.json",
  "package-lock.json",
  "tsconfig.base.json",
  ".gitignore",
  ".env.example",
  ".env.production.example",
  "README.md",
  "docker-compose.yml",
  "docker-compose.prod.yml",
  "apps",
  "packages",
  "infra",
  "docs",
  "prototype",
  "skills"
];
var EXCLUDED_SOURCE_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  "dist",
  ".venv",
  "__pycache__",
  ".git",
  "data",
  ".turbo",
  ".cache"
]);
function isExcludedSourceRelPath(relPath) {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized) return false;
  const parts = normalized.split("/").filter(Boolean);
  for (const seg of parts) {
    if (EXCLUDED_SOURCE_DIRS.has(seg)) return true;
    if (seg === ".DS_Store" || seg === "Thumbs.db" || seg.startsWith("._")) return true;
  }
  const base = (parts[parts.length - 1] || "").toLowerCase();
  if ((base === ".env" || base.startsWith(".env.")) && base !== ".env.example" && base !== ".env.production.example") {
    return true;
  }
  if (base === "credentials.json" || base.endsWith(".pyc") || base.endsWith(".log") || base.endsWith(".pem") || base.endsWith(".key")) {
    return true;
  }
  if (parts[0] === "skills" && base.endsWith(".zip")) return true;
  return false;
}
function collectCleanSourceFiles(rootDir) {
  const relFiles = [];
  let totalBytes = 0;
  const walk = (rel) => {
    if (isExcludedSourceRelPath(rel)) return;
    const abs = path2.join(rootDir, rel);
    if (!fs2.existsSync(abs)) return;
    const st = fs2.lstatSync(abs);
    if (st.isSymbolicLink()) return;
    if (st.isFile()) {
      relFiles.push(rel.replace(/\\/g, "/"));
      totalBytes += st.size;
      return;
    }
    if (st.isDirectory()) {
      for (const entry of fs2.readdirSync(abs)) {
        walk(path2.join(rel, entry));
      }
    }
  };
  for (const top of ALLOWED_SOURCE_TOP_ENTRIES) {
    if (fs2.existsSync(path2.join(rootDir, top))) {
      walk(top);
    }
  }
  relFiles.sort();
  return { relFiles, totalBytes };
}
function parseCliArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const cur = argv[i];
    if (cur.startsWith("--")) {
      const eqIdx = cur.indexOf("=");
      if (eqIdx > 2) {
        flags[cur.slice(2, eqIdx)] = cur.slice(eqIdx + 1);
      } else {
        const key = cur.slice(2);
        const next = argv[i + 1];
        if (next !== void 0 && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (cur === "-h") {
      flags["help"] = true;
    } else if (cur === "-v") {
      flags["version"] = true;
    } else {
      positionals.push(cur);
    }
  }
  return { positionals, flags };
}
function getStrFlag(flags, name) {
  const v = flags[name];
  return typeof v === "string" ? v : void 0;
}
function getBoolFlag(flags, name) {
  const v = flags[name];
  return v === true || v === "true" || v === "1";
}
function parseSiteIdsFlag(raw) {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "all" || trimmed === "global") return [];
  return trimmed.split(",").map((s) => s.trim()).filter(Boolean);
}
function readCredStore() {
  if (!fs2.existsSync(CRED_FILE)) {
    return { defaultProfile: "default", profiles: {} };
  }
  try {
    const parsed = JSON.parse(fs2.readFileSync(CRED_FILE, "utf8"));
    return {
      defaultProfile: parsed.defaultProfile || "default",
      profiles: parsed.profiles || {}
    };
  } catch {
    return { defaultProfile: "default", profiles: {} };
  }
}
function writeCredStore(store) {
  fs2.mkdirSync(CRED_DIR, { recursive: true, mode: 448 });
  fs2.writeFileSync(CRED_FILE, JSON.stringify(store, null, 2), { mode: 384 });
  try {
    fs2.chmodSync(CRED_FILE, 384);
  } catch {
  }
}
function resolveProfile(flags) {
  const store = readCredStore();
  const profileName = getStrFlag(flags, "profile") || store.defaultProfile || "default";
  const cred = store.profiles[profileName] || null;
  const serverUrl = (getStrFlag(flags, "server") || cred?.serverUrl || process.env.OMNIDESK_SERVER_URL || "http://127.0.0.1:8788").replace(/\/+$/, "");
  return { profileName, cred, serverUrl };
}
function output(data, asJson, humanText) {
  if (asJson) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (humanText) {
    console.log(humanText);
    return;
  }
  console.log(JSON.stringify(data, null, 2));
}
function fail(message, code = 1, asJson = false) {
  if (asJson) {
    console.error(JSON.stringify({ ok: false, error: message, exitCode: code }));
  } else {
    console.error(`[omnidesk] \u9519\u8BEF: ${message}`);
  }
  process.exit(code);
}
async function apiRequest(flags, method, apiPath, options) {
  const asJson = getBoolFlag(flags, "json");
  const { cred, serverUrl } = resolveProfile(flags);
  const requireAuth = options?.requireAuth !== false;
  if (requireAuth && !cred?.token) {
    fail('\u5F53\u524D Profile \u672A\u7ED1\u5B9A\u8BBE\u5907\u4EE4\u724C\uFF0C\u8BF7\u5148\u6267\u884C: omnidesk auth login --server <url> --name "<\u8BBE\u5907\u540D>"', 3, asJson);
  }
  const headers = {};
  if (cred?.token) {
    headers["Authorization"] = `Bearer ${cred.token}`;
  }
  let body;
  if (options?.formData) {
    body = options.formData;
  } else if (options?.body !== void 0) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const url = `${serverUrl}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;
  let res;
  try {
    res = await fetch(url, { method, headers, body });
  } catch (err) {
    fail(`\u65E0\u6CD5\u8FDE\u63A5\u670D\u52A1\u5668 ${serverUrl}: ${err instanceof Error ? err.message : String(err)}`, 5, asJson);
  }
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const msg = parsed?.message ? Array.isArray(parsed.message) ? parsed.message.join("; ") : String(parsed.message) : text || `HTTP ${res.status}`;
    const exitCode = res.status === 401 ? 3 : res.status === 403 ? 4 : res.status >= 500 ? 5 : 2;
    fail(`${msg} (HTTP ${res.status})`, exitCode, asJson);
  }
  return parsed;
}
async function apiDownloadBuffer(flags, apiPath) {
  const asJson = getBoolFlag(flags, "json");
  const { cred, serverUrl } = resolveProfile(flags);
  if (!cred?.token) {
    fail("\u5F53\u524D Profile \u672A\u7ED1\u5B9A\u8BBE\u5907\u4EE4\u724C\uFF0C\u8BF7\u5148\u6267\u884C omnidesk auth login", 3, asJson);
  }
  const url = `${serverUrl}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${cred.token}` } });
  } catch (err) {
    fail(`\u4E0B\u8F7D\u8BF7\u6C42\u5931\u8D25: ${err instanceof Error ? err.message : String(err)}`, 5, asJson);
  }
  if (!res.ok) {
    fail(`\u4E0B\u8F7D\u5931\u8D25 (HTTP ${res.status}): ${await res.text()}`, res.status === 404 ? 2 : 5, asJson);
  }
  return { buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
}
async function waitForJob(flags, jobId) {
  const asJson = getBoolFlag(flags, "json");
  while (true) {
    const data = await apiRequest(flags, "GET", `/api/v1/jobs/${jobId}`);
    const job = data.item;
    if (!asJson) {
      process.stdout.write(`\r[job ${jobId.slice(0, 8)}] ${job.status} ${job.progressPct}%   `);
    }
    if (job.status === "succeeded" || job.status === "failed") {
      if (!asJson) process.stdout.write("\n");
      return job;
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
}
async function waitForSystemRestart(flags, expectedReleaseNo) {
  const { cred, serverUrl } = resolveProfile(flags);
  await new Promise((r) => setTimeout(r, 1600));
  const deadline = Date.now() + 45e3;
  let healthy = false;
  let releaseVerified = false;
  let pid;
  while (Date.now() < deadline) {
    try {
      const hRes = await fetch(`${serverUrl}/api/health`);
      if (hRes.ok) {
        healthy = true;
        if (cred?.token) {
          const sRes = await fetch(`${serverUrl}/api/v1/system/status`, {
            headers: { Authorization: `Bearer ${cred.token}` }
          });
          if (sRes.ok) {
            const st = await sRes.json();
            pid = st.pid;
            if (!expectedReleaseNo || st.activeSystemRelease?.releaseNo === expectedReleaseNo) {
              releaseVerified = true;
              break;
            }
          } else {
            break;
          }
        } else {
          break;
        }
      }
    } catch {
    }
    await new Promise((r) => setTimeout(r, 1400));
  }
  return { healthy, releaseVerified, pid };
}
function findRepoRoot(startDir = process.cwd()) {
  let cur = path2.resolve(startDir);
  for (let i = 0; i < 6; i++) {
    if (fs2.existsSync(path2.join(cur, "package.json")) && (fs2.existsSync(path2.join(cur, "apps/console/package.json")) || fs2.existsSync(path2.join(cur, "apps/api/package.json")))) {
      return cur;
    }
    const parent = path2.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}
function collectFilesStats(dir) {
  let fileCount = 0;
  let totalBytes = 0;
  const walk = (d) => {
    for (const entry of fs2.readdirSync(d, { withFileTypes: true })) {
      const full = path2.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        fileCount++;
        totalBytes += fs2.statSync(full).size;
      }
    }
  };
  walk(dir);
  return { fileCount, totalBytes };
}
function printHelp() {
  console.log(`\u730E\u770BAgent\u5BA2\u670D\u7CFB\u7EDF\uFF08AIChat\uFF09CLI v${CLI_VERSION} \u2014 \u5168\u91CF\u540E\u53F0\u7BA1\u7406\u3001AI \u7F16\u6392\u3001\u9875\u9762\u4E0E\u5168\u6808\u7CFB\u7EDF\u4EE3\u7801\u5728\u7EBF\u70ED\u53D1\u5E03\u5DE5\u5177

\u7528\u6CD5:
  omnidesk <\u547D\u4EE4> [\u5B50\u547D\u4EE4] [\u9009\u9879]

\u5E38\u7528\u547D\u4EE4:
  auth login / status / profiles / use / logout / password / devices / revoke / pair-pending / pair-approve / pair-reject / upgrade-skill
  health | dashboard [--range 7d|30d] [--site <siteId>]
  sites list / get <id> / diagnostics <id> / create / update <id> / rotate-secret <id> / delete <id> / demo-init / demo-clear
  sites faq-config get <siteId> / set <siteId> [--faq-enabled ...] [--portal-enabled ...] [--theme <key>] [--custom-css ...]
  sites domains list <siteId> / add <siteId> --domain <d> / verify <siteId> <domId> / set-primary <siteId> <domId> / delete <siteId> <domId>
  conversations list [--status ...] [--site <siteId>] / get / reply / note / takeover / handback / resolve / copilot / analyze
  leads list / get <id> / create --site <siteId> ... / update <id> ... / parse-preview --raw-text "..." / clean <id> / batch-clean / export [--out leads.csv] / delete <id>
  knowledge list / create / upload <file> / scope <id> --sites <id1,id2|global> / sync <id> / reindex [--wait] / search <q> / delete <id>
  faqs list / get <id> / create / update <id> / export <id> / publish <id> / archive <id> / generate / batch-generate / reviews / revision <faqId> <revId> --action approve|reject|rollback / delete <id> / config get|set
  faq list / generate --source <id> [--wait] / mine [--days 14] [--wait] / update <id> / approve / reject / publish / batch-publish / delete
  faq-portal themes / pull [--theme default] [--release <no>] --out <dir> / preview --dir <dir> [--site <id|key>] [--port 4175] [--mock]
  keywords list / create --keyword "<\u8BCD>" / batch-create --lines "..." / update <id> / delete <id>
  ai providers list / create / update <id> / fetch-models <id> / test <id> / delete <id>
  ai routes get [--site <siteId>] / set --scene <scene> --provider <id> --model <model> / reset <scene> --site <siteId>
  ai policy get / set | ai usage [--range 7d] [--site <siteId>]
  procedures list / create --name ... --trigger ... --steps ... / update <id> ... / toggle <id> / delete <id>
  connectors list / create --name ... --type mcp|rest --endpoint ... / update <id> ... / test <id> / delete <id>
  qa list [--site <siteId>] / gaps [--site <siteId>] / run [--limit 20] [--site <siteId>] [--wait]
  users list / create --username <\u8D26\u53F7> --name <\u59D3\u540D> --password <\u5BC6\u7801> / update <id> / reset-password <id> --password <\u65B0\u5BC6\u7801> / delete <id> / logs <id>
  jobs list / get <id> / watch <id> | audit list [--limit 50]
  web pull / build / deploy [--target console|widget|faq-portal] [--theme <key>] [--dir <dir>] --note "<\u8BF4\u660E>" [--dry-run] / releases / current / rollback <releaseNo>
  system status / pull [--out ./omnidesk-src] / deploy [--dir <repoDir>] --note "<\u8BF4\u660E>" [--with-web true|false] [--dry-run] / releases / rollback <releaseNo>

\u5168\u5C40\u9009\u9879:
  --json             \u4EE5 JSON \u683C\u5F0F\u8F93\u51FA\u7ED3\u679C
  --profile <name>   \u4F7F\u7528\u6307\u5B9A\u7684\u51ED\u636E Profile
  --server <url>     \u8986\u76D6\u76EE\u6807\u670D\u52A1\u5668\u5730\u5740
  --wait             \u7B49\u5F85\u5F02\u6B65\u4EFB\u52A1\u6267\u884C\u5B8C\u6210
`);
}
async function main() {
  const { positionals, flags } = parseCliArgs(process.argv.slice(2));
  const asJson = getBoolFlag(flags, "json");
  if (flags["version"]) {
    output({ version: CLI_VERSION }, asJson, `omnidesk-cli v${CLI_VERSION}`);
    return;
  }
  if (flags["help"] || positionals.length === 0) {
    printHelp();
    return;
  }
  const [cmd, sub, arg1] = positionals;
  if (cmd === "auth") {
    if (sub === "login") {
      const store = readCredStore();
      const profileName = getStrFlag(flags, "profile") || "default";
      const serverUrl = (getStrFlag(flags, "server") || "http://127.0.0.1:8788").replace(/\/+$/, "");
      const webUrl = (getStrFlag(flags, "web-url") || serverUrl).replace(/\/+$/, "");
      const deviceName = getStrFlag(flags, "name") || `${os.hostname()}-${process.platform}`;
      const scopesRaw = getStrFlag(flags, "scopes") || "read,ops:write,web:deploy,auth:admin";
      const requestedScopes = scopesRaw.split(",").map((s) => s.trim()).filter(Boolean);
      const startRes = await apiRequest({ ...flags, server: serverUrl }, "POST", "/api/v1/cli/pair/start", {
        requireAuth: false,
        body: {
          deviceName,
          hostname: os.hostname(),
          platform: `${process.platform}/${process.arch}`,
          requestedScopes
        }
      });
      const approveUrl = `${webUrl}/cli?code=${encodeURIComponent(startRes.code)}`;
      if (!asJson) {
        console.log(`
\u914D\u5BF9\u77ED\u7801: ${startRes.code}`);
        console.log(`\u5BA1\u6279\u94FE\u63A5: ${approveUrl}`);
        console.log(`\u6709\u6548\u671F\u81F3: ${startRes.expiresAt}`);
        console.log("\u8BF7\u5728\u7BA1\u7406\u540E\u53F0\u70B9\u51FB\u300C\u6279\u51C6\u6388\u6743\u300D\uFF0C\u5F53\u524D\u7EC8\u7AEF\u6B63\u5728\u7B49\u5F85\u786E\u8BA4...\n");
      } else {
        console.error(JSON.stringify({ event: "pair_started", code: startRes.code, approveUrl }));
      }
      const deadline = Date.now() + 10 * 60 * 1e3;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, startRes.pollIntervalMs || 2500));
        const pollRes = await apiRequest({ ...flags, server: serverUrl }, "POST", "/api/v1/cli/pair/poll", {
          requireAuth: false,
          body: { code: startRes.code, pollSecret: startRes.pollSecret }
        });
        if (pollRes.status === "approved" && pollRes.token) {
          store.profiles[profileName] = {
            serverUrl,
            webUrl,
            token: pollRes.token,
            deviceId: pollRes.deviceId || "",
            deviceName: pollRes.deviceName || deviceName,
            scopes: pollRes.scopes || requestedScopes,
            savedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          store.defaultProfile = profileName;
          writeCredStore(store);
          output(
            {
              ok: true,
              profile: profileName,
              serverUrl,
              deviceId: pollRes.deviceId,
              deviceName: pollRes.deviceName || deviceName,
              scopes: pollRes.scopes
            },
            asJson,
            `\u8BBE\u5907\u6388\u6743\u6210\u529F\uFF01\u5DF2\u4FDD\u5B58\u81F3 Profile\u300C${profileName}\u300D(\u6743\u9650 0600)\u3002`
          );
          return;
        }
        if (pollRes.status === "rejected") {
          fail("\u7BA1\u7406\u5458\u5DF2\u62D2\u7EDD\u672C\u6B21\u8BBE\u5907\u6388\u6743\u7533\u8BF7", 3, asJson);
        }
        if (pollRes.status === "expired") {
          fail("\u914D\u5BF9\u77ED\u7801\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u6267\u884C omnidesk auth login", 3, asJson);
        }
      }
      fail("\u7B49\u5F85\u540E\u53F0\u5BA1\u6279\u8D85\u65F6\uFF0810 \u5206\u949F\uFF09", 5, asJson);
    }
    if (sub === "status") {
      const { profileName, cred, serverUrl } = resolveProfile(flags);
      if (!cred?.token) {
        output(
          { authenticated: false, profile: profileName, serverUrl, cliVersion: CLI_VERSION },
          asJson,
          `\u672A\u7ED1\u5B9A\u8BBE\u5907\u4EE4\u724C (Profile: ${profileName}, Server: ${serverUrl})`
        );
        return;
      }
      const me = await apiRequest(flags, "GET", "/api/v1/auth/me");
      const meta = await apiRequest(flags, "GET", "/api/v1/cli/skill-meta");
      const updateHint = meta?.minCompatibleCliVersion && meta.minCompatibleCliVersion > CLI_VERSION ? `\u670D\u52A1\u7AEF\u8981\u6C42 CLI >= ${meta.minCompatibleCliVersion}\uFF0C\u8BF7\u8FD0\u884C omnidesk auth upgrade-skill \u66F4\u65B0` : meta?.version && meta.version !== CLI_VERSION ? `\u670D\u52A1\u7AEF\u5DF2\u6709\u65B0\u7248 Skill (v${meta.version})\uFF0C\u53EF\u8FD0\u884C omnidesk auth upgrade-skill \u540C\u6B65\u66F4\u65B0` : null;
      output(
        {
          authenticated: true,
          profile: profileName,
          serverUrl,
          cliVersion: CLI_VERSION,
          serverSkillVersion: meta?.version,
          updateHint,
          actor: me.actor
        },
        asJson,
        `\u5DF2\u8FDE\u63A5 ${serverUrl} | Profile: ${profileName} | \u8BBE\u5907: ${me.actor?.name} | \u6743\u9650: ${(me.actor?.scopes || []).join(", ")}${updateHint ? `
\u63D0\u793A: ${updateHint}` : ""}`
      );
      return;
    }
    if (sub === "profiles") {
      const store = readCredStore();
      const list = Object.entries(store.profiles).map(([name, p]) => ({
        name,
        isDefault: name === store.defaultProfile,
        serverUrl: p.serverUrl,
        deviceName: p.deviceName,
        scopes: p.scopes,
        savedAt: p.savedAt
      }));
      output({ defaultProfile: store.defaultProfile, profiles: list }, asJson);
      return;
    }
    if (sub === "use") {
      if (!arg1) fail("\u8BF7\u6307\u5B9A Profile \u540D\u79F0: omnidesk auth use <profile>", 2, asJson);
      const store = readCredStore();
      if (!store.profiles[arg1]) fail(`Profile \u4E0D\u5B58\u5728: ${arg1}`, 2, asJson);
      store.defaultProfile = arg1;
      writeCredStore(store);
      output({ ok: true, defaultProfile: arg1 }, asJson, `\u5DF2\u5207\u6362\u9ED8\u8BA4 Profile \u4E3A: ${arg1}`);
      return;
    }
    if (sub === "logout") {
      const store = readCredStore();
      const target = getStrFlag(flags, "profile") || store.defaultProfile || "default";
      delete store.profiles[target];
      writeCredStore(store);
      output({ ok: true, removedProfile: target }, asJson, `\u5DF2\u6E05\u9664\u672C\u5730 Profile\u300C${target}\u300D\u51ED\u636E`);
      return;
    }
    if (sub === "password") {
      const currentPassword = getStrFlag(flags, "current");
      const newPassword = getStrFlag(flags, "new") || getStrFlag(flags, "password");
      if (!currentPassword || !newPassword) {
        fail('\u8BF7\u63D0\u4F9B --current "<\u5F53\u524D\u5BC6\u7801>" \u4E0E --new "<\u65B0\u5BC6\u7801>"', 2, asJson);
      }
      output(
        await apiRequest(flags, "PATCH", "/api/v1/auth/password", {
          body: { currentPassword, newPassword }
        }),
        asJson
      );
      return;
    }
    if (sub === "devices") {
      output(await apiRequest(flags, "GET", "/api/v1/cli/devices"), asJson);
      return;
    }
    if (sub === "revoke") {
      if (!arg1) fail("\u8BF7\u63D0\u4F9B\u8BBE\u5907 ID: omnidesk auth revoke <deviceId>", 2, asJson);
      const data = await apiRequest(flags, "POST", `/api/v1/cli/devices/${arg1}/revoke`, { body: {} });
      output(data, asJson, `\u5DF2\u540A\u9500\u8BBE\u5907 ${arg1}`);
      return;
    }
    if (sub === "pair-pending") {
      output(await apiRequest(flags, "GET", "/api/v1/cli/pair/pending"), asJson);
      return;
    }
    if (sub === "pair-approve") {
      const code = arg1 || getStrFlag(flags, "code");
      if (!code) fail("\u8BF7\u63D0\u4F9B\u914D\u5BF9\u77ED\u7801: omnidesk auth pair-approve <OMD-XXXXXX>", 2, asJson);
      const scopesRaw = getStrFlag(flags, "scopes");
      const scopes = scopesRaw ? scopesRaw.split(",").map((s) => s.trim()).filter(Boolean) : void 0;
      output(
        await apiRequest(flags, "POST", `/api/v1/cli/pair/${encodeURIComponent(code)}/approve`, {
          body: scopes ? { scopes } : {}
        }),
        asJson
      );
      return;
    }
    if (sub === "pair-reject") {
      const code = arg1 || getStrFlag(flags, "code");
      if (!code) fail("\u8BF7\u63D0\u4F9B\u914D\u5BF9\u77ED\u7801: omnidesk auth pair-reject <OMD-XXXXXX>", 2, asJson);
      output(
        await apiRequest(flags, "POST", `/api/v1/cli/pair/${encodeURIComponent(code)}/reject`, {
          body: {}
        }),
        asJson
      );
      return;
    }
    if (sub === "upgrade-skill") {
      const installTarget = getStrFlag(flags, "target") || "all";
      const { buffer } = await apiDownloadBuffer(flags, "/api/v1/cli/skill-package");
      const tmpDir = path2.join(os.tmpdir(), `omnidesk-skill-up-${Date.now()}`);
      const zipPath = path2.join(tmpDir, "skill.zip");
      fs2.mkdirSync(tmpDir, { recursive: true });
      try {
        fs2.writeFileSync(zipPath, buffer);
        let extracted = false;
        const unzipRes = spawnSync("unzip", ["-q", "-o", zipPath, "-d", tmpDir], { stdio: "pipe" });
        if (unzipRes.status === 0) {
          extracted = true;
        } else {
          const pyRes = spawnSync("python3", ["-m", "zipfile", "-e", zipPath, tmpDir], { stdio: "pipe" });
          if (pyRes.status === 0) extracted = true;
        }
        if (!extracted) {
          fail("\u672C\u673A\u7F3A\u5C11 unzip \u6216 python3\uFF0C\u65E0\u6CD5\u81EA\u52A8\u89E3\u538B Skill \u5347\u7EA7\u5305", 6, asJson);
        }
        const skillDir = path2.join(tmpDir, "omnidesk-admin");
        if (process.platform === "win32") {
          const psRes = spawnSync(
            "powershell",
            ["-ExecutionPolicy", "Bypass", "-File", path2.join(skillDir, "scripts/install.ps1")],
            { stdio: "pipe" }
          );
          if (psRes.status !== 0) {
            fail(`Windows \u5B89\u88C5\u811A\u672C\u6267\u884C\u5931\u8D25: ${psRes.stderr?.toString() || ""}`, 6, asJson);
          }
        } else {
          const shRes = spawnSync("bash", [path2.join(skillDir, "scripts/install.sh"), installTarget], {
            stdio: "pipe"
          });
          if (shRes.status !== 0) {
            fail(`\u5B89\u88C5\u811A\u672C\u6267\u884C\u5931\u8D25: ${shRes.stderr?.toString() || ""}`, 6, asJson);
          }
        }
        const cfgPath = path2.join(skillDir, "config.template.json");
        const cfg = fs2.existsSync(cfgPath) ? JSON.parse(fs2.readFileSync(cfgPath, "utf8")) : {};
        output(
          {
            ok: true,
            upgradedVersion: cfg.skillVersion || "latest",
            installTarget,
            bytes: buffer.length
          },
          asJson,
          `\u5DF2\u4ECE\u7EBF\u4E0A\u62C9\u53D6\u5E76\u5347\u7EA7\u672C\u673A omnidesk CLI \u4E0E Skill \u81F3 v${cfg.skillVersion || "latest"} (${installTarget})`
        );
        return;
      } finally {
        fs2.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  }
  if (cmd === "health") {
    const data = await apiRequest(flags, "GET", "/api/health", { requireAuth: false });
    output(data, asJson);
    return;
  }
  if (cmd === "dashboard") {
    const range = getStrFlag(flags, "range") || "7d";
    const site = getStrFlag(flags, "site");
    const qs = new URLSearchParams({ range });
    if (site) qs.set("siteId", site);
    const data = await apiRequest(flags, "GET", `/api/v1/dashboard/overview?${qs}`);
    output(data, asJson);
    return;
  }
  if (cmd === "sites") {
    if (sub === "list") {
      output(await apiRequest(flags, "GET", "/api/v1/sites"), asJson);
      return;
    }
    if (sub === "get" && arg1) {
      const list = await apiRequest(flags, "GET", "/api/v1/sites");
      const found = (list.items || []).find((s) => s.id === arg1 || s.siteKey === arg1);
      if (!found) fail(`\u672A\u627E\u5230\u7AD9\u70B9: ${arg1}`, 2, asJson);
      output({ item: found }, asJson);
      return;
    }
    if (sub === "diagnostics" && arg1) {
      output(await apiRequest(flags, "GET", `/api/v1/sites/${arg1}/diagnostics`), asJson);
      return;
    }
    if (sub === "demo-init") {
      output(await apiRequest(flags, "POST", "/api/v1/sites/demo/init", { body: {} }), asJson);
      return;
    }
    if (sub === "demo-clear") {
      output(await apiRequest(flags, "DELETE", "/api/v1/sites/demo"), asJson);
      return;
    }
    if (sub === "create") {
      const name = getStrFlag(flags, "name");
      const domain = getStrFlag(flags, "domain");
      if (!name || !domain) fail("\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570 --name \u4E0E --domain", 2, asJson);
      const body = {
        name,
        domain,
        themeColor: getStrFlag(flags, "color") || "#0F62FE"
      };
      if (getStrFlag(flags, "chat-mode")) body.chatMode = getStrFlag(flags, "chat-mode");
      if (getStrFlag(flags, "brand-title")) body.brandTitle = getStrFlag(flags, "brand-title");
      if (getStrFlag(flags, "welcome")) body.welcome = getStrFlag(flags, "welcome");
      if (getStrFlag(flags, "kb-scope")) body.kbScope = getStrFlag(flags, "kb-scope");
      output(await apiRequest(flags, "POST", "/api/v1/sites", { body }), asJson);
      return;
    }
    if (sub === "update" && arg1) {
      let body = {};
      const jsonFile = getStrFlag(flags, "json-file");
      if (jsonFile) {
        if (!fs2.existsSync(jsonFile)) fail(`JSON \u914D\u7F6E\u6587\u4EF6\u4E0D\u5B58\u5728: ${jsonFile}`, 2, asJson);
        body = JSON.parse(fs2.readFileSync(jsonFile, "utf8"));
      }
      if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
      if (getStrFlag(flags, "status")) body.status = getStrFlag(flags, "status");
      if (getStrFlag(flags, "chat-mode")) body.chatMode = getStrFlag(flags, "chat-mode");
      if (getStrFlag(flags, "domains")) {
        body.allowedDomains = getStrFlag(flags, "domains").split(",").map((d) => d.trim()).filter(Boolean);
      }
      const themePatch = { ...body.themeJson || {} };
      if (getStrFlag(flags, "short-name")) themePatch.shortName = getStrFlag(flags, "short-name");
      if (getStrFlag(flags, "color")) themePatch.themeColor = getStrFlag(flags, "color");
      if (getStrFlag(flags, "position")) themePatch.position = getStrFlag(flags, "position");
      if (getStrFlag(flags, "brand-title")) themePatch.brandTitle = getStrFlag(flags, "brand-title");
      if (getStrFlag(flags, "welcome")) themePatch.welcome = getStrFlag(flags, "welcome");
      if (getStrFlag(flags, "kb-scope")) themePatch.kbScope = getStrFlag(flags, "kb-scope");
      if (getStrFlag(flags, "host-style")) themePatch.hostStyle = getStrFlag(flags, "host-style");
      if (getStrFlag(flags, "quick-prompts")) {
        themePatch.quickPrompts = getStrFlag(flags, "quick-prompts").split(",").map((p) => p.trim()).filter(Boolean);
      }
      if (flags["hmac-enabled"] !== void 0) themePatch.hmacEnabled = getBoolFlag(flags, "hmac-enabled");
      if (flags["spa-tracking"] !== void 0) themePatch.spaTracking = getBoolFlag(flags, "spa-tracking");
      if (Object.keys(themePatch).length > 0) body.themeJson = themePatch;
      const mktPatch = { ...body.marketingConfigJson || {} };
      if (getStrFlag(flags, "persona-name")) mktPatch.personaName = getStrFlag(flags, "persona-name");
      if (getStrFlag(flags, "persona-title")) mktPatch.personaTitle = getStrFlag(flags, "persona-title");
      if (getStrFlag(flags, "value-hook")) mktPatch.valueHook = getStrFlag(flags, "value-hook");
      if (getStrFlag(flags, "sla-text")) mktPatch.slaText = getStrFlag(flags, "sla-text");
      if (getStrFlag(flags, "lead-timing")) mktPatch.leadTriggerTiming = getStrFlag(flags, "lead-timing");
      if (getStrFlag(flags, "system-prompt")) mktPatch.customSystemPrompt = getStrFlag(flags, "system-prompt");
      if (getStrFlag(flags, "intent-keywords")) {
        mktPatch.highIntentKeywords = getStrFlag(flags, "intent-keywords").split(",").map((k) => k.trim()).filter(Boolean);
      }
      if (flags["persist-history"] !== void 0) mktPatch.persistVisitorHistory = getBoolFlag(flags, "persist-history");
      if (flags["show-citations"] !== void 0) mktPatch.showCitations = getBoolFlag(flags, "show-citations");
      if (Object.keys(mktPatch).length > 0) body.marketingConfigJson = mktPatch;
      output(await apiRequest(flags, "PATCH", `/api/v1/sites/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "rotate-secret" && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/sites/${arg1}/rotate-secret`, { body: {} }), asJson);
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/sites/${arg1}`), asJson);
      return;
    }
    if (sub === "faq-config") {
      const action = positionals[2];
      const siteId = positionals[3] || getStrFlag(flags, "site");
      if (!siteId) fail("\u8BF7\u63D0\u4F9B\u7AD9\u70B9 ID: omnidesk sites faq-config get|set <siteId>", 2, asJson);
      if (action === "get") {
        output(await apiRequest(flags, "GET", `/api/v1/sites/${siteId}/faq-config`), asJson);
        return;
      }
      if (action === "set") {
        const body = {};
        if (flags["faq-enabled"] !== void 0) body.faqEnabled = getBoolFlag(flags, "faq-enabled");
        if (flags["portal-enabled"] !== void 0) body.portalEnabled = getBoolFlag(flags, "portal-enabled");
        if (getStrFlag(flags, "disabled-action")) body.disabledAction = getStrFlag(flags, "disabled-action");
        if (flags["redirect-url"] !== void 0) body.redirectUrl = getStrFlag(flags, "redirect-url") || "";
        if (getStrFlag(flags, "redirect-status")) body.redirectStatus = Number(getStrFlag(flags, "redirect-status"));
        if (flags["preserve-path"] !== void 0) body.preservePathOnRedirect = getBoolFlag(flags, "preserve-path");
        if (flags["allow-default-path"] !== void 0) body.allowDefaultPathAccess = getBoolFlag(flags, "allow-default-path");
        if (flags["force-primary"] !== void 0) body.forcePrimaryDomain = getBoolFlag(flags, "force-primary");
        if (flags["include-global"] !== void 0) body.includeGlobalFaqs = getBoolFlag(flags, "include-global");
        if (flags["embed-widget"] !== void 0) body.embedWidget = getBoolFlag(flags, "embed-widget");
        if (flags["seo-index"] !== void 0) body.seoRobotsIndex = getBoolFlag(flags, "seo-index");
        if (getStrFlag(flags, "page-size")) body.pageSize = Number(getStrFlag(flags, "page-size"));
        if (getStrFlag(flags, "theme")) body.themeKey = getStrFlag(flags, "theme");
        if (getStrFlag(flags, "portal-title")) body.portalTitle = getStrFlag(flags, "portal-title");
        if (getStrFlag(flags, "portal-subtitle")) body.portalSubtitle = getStrFlag(flags, "portal-subtitle");
        if (flags["home-url"] !== void 0) body.homeUrl = getStrFlag(flags, "home-url") || "";
        if (flags["logo-url"] !== void 0) body.logoUrl = getStrFlag(flags, "logo-url") || "";
        if (flags["favicon-url"] !== void 0) body.faviconUrl = getStrFlag(flags, "favicon-url") || "";
        if (getStrFlag(flags, "footer-text")) body.footerText = getStrFlag(flags, "footer-text");
        if (getStrFlag(flags, "seo-description")) body.seoDescription = getStrFlag(flags, "seo-description");
        if (flags["custom-css"] !== void 0) body.customCss = getStrFlag(flags, "custom-css") || "";
        if (getStrFlag(flags, "custom-css-file")) {
          const cssFile = getStrFlag(flags, "custom-css-file");
          if (!fs2.existsSync(cssFile)) fail(`CSS \u6587\u4EF6\u4E0D\u5B58\u5728: ${cssFile}`, 2, asJson);
          body.customCss = fs2.readFileSync(cssFile, "utf8");
        }
        if (getStrFlag(flags, "header-links-json")) {
          body.headerLinks = JSON.parse(getStrFlag(flags, "header-links-json"));
        }
        output(await apiRequest(flags, "PATCH", `/api/v1/sites/${siteId}/faq-config`, { body }), asJson);
        return;
      }
    }
    if (sub === "domains") {
      const action = positionals[2];
      const siteId = positionals[3] || getStrFlag(flags, "site");
      const domainId = positionals[4];
      if (!siteId) fail("\u8BF7\u63D0\u4F9B\u7AD9\u70B9 ID: omnidesk sites domains list|add|verify|set-primary|delete <siteId>", 2, asJson);
      if (action === "list") {
        output(await apiRequest(flags, "GET", `/api/v1/sites/${siteId}/faq-domains`), asJson);
        return;
      }
      if (action === "add") {
        const domain = getStrFlag(flags, "domain") || positionals[4];
        if (!domain) fail("\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570 --domain <help.example.com>", 2, asJson);
        output(
          await apiRequest(flags, "POST", `/api/v1/sites/${siteId}/faq-domains`, {
            body: {
              domain,
              isPrimary: flags["primary"] !== void 0 ? getBoolFlag(flags, "primary") : void 0,
              protocol: getStrFlag(flags, "protocol") || "https",
              dnsRecordType: getStrFlag(flags, "record-type") || "CNAME"
            }
          }),
          asJson
        );
        return;
      }
      if (action === "verify" && domainId) {
        output(
          await apiRequest(flags, "POST", `/api/v1/sites/${siteId}/faq-domains/${domainId}/verify`, { body: {} }),
          asJson
        );
        return;
      }
      if (action === "set-primary" && domainId) {
        output(
          await apiRequest(flags, "POST", `/api/v1/sites/${siteId}/faq-domains/${domainId}/set-primary`, { body: {} }),
          asJson
        );
        return;
      }
      if (action === "delete" && domainId) {
        output(
          await apiRequest(flags, "DELETE", `/api/v1/sites/${siteId}/faq-domains/${domainId}`),
          asJson
        );
        return;
      }
    }
  }
  if (cmd === "conversations") {
    if (sub === "list") {
      const status = getStrFlag(flags, "status") || "all";
      const site = getStrFlag(flags, "site");
      const q = getStrFlag(flags, "q") || "";
      const qs = new URLSearchParams({ status });
      if (site) qs.set("siteId", site);
      if (q) qs.set("q", q);
      output(await apiRequest(flags, "GET", `/api/v1/conversations?${qs}`), asJson);
      return;
    }
    if (sub === "get" && arg1) {
      output(await apiRequest(flags, "GET", `/api/v1/conversations/${arg1}`), asJson);
      return;
    }
    if ((sub === "reply" || sub === "note") && arg1) {
      const content = getStrFlag(flags, "content");
      if (!content) fail('\u8BF7\u63D0\u4F9B --content "<\u5185\u5BB9>"', 2, asJson);
      output(
        await apiRequest(flags, "POST", `/api/v1/conversations/${arg1}/messages`, {
          body: { content, internalNote: sub === "note" }
        }),
        asJson
      );
      return;
    }
    if (["takeover", "handback", "resolve", "copilot", "analyze"].includes(sub || "") && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/conversations/${arg1}/${sub}`, { body: {} }), asJson);
      return;
    }
  }
  if (cmd === "leads") {
    if (sub === "list") {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, "site")) qs.set("siteId", getStrFlag(flags, "site"));
      if (getStrFlag(flags, "status")) qs.set("status", getStrFlag(flags, "status"));
      if (getStrFlag(flags, "intent")) qs.set("intentLevel", getStrFlag(flags, "intent"));
      if (getStrFlag(flags, "clean-status")) qs.set("cleanStatus", getStrFlag(flags, "clean-status"));
      if (getStrFlag(flags, "channel")) qs.set("captureChannel", getStrFlag(flags, "channel"));
      if (getStrFlag(flags, "q")) qs.set("q", getStrFlag(flags, "q"));
      const suffix = qs.toString() ? `?${qs}` : "";
      output(await apiRequest(flags, "GET", `/api/v1/leads${suffix}`), asJson);
      return;
    }
    if (sub === "get" && arg1) {
      output(await apiRequest(flags, "GET", `/api/v1/leads/${arg1}`), asJson);
      return;
    }
    if (sub === "parse-preview") {
      const rawText = getStrFlag(flags, "raw-text") || arg1;
      if (!rawText) fail('\u8BF7\u63D0\u4F9B --raw-text "<\u5BA2\u6237\u7EBF\u7D22\u539F\u8BDD>"', 2, asJson);
      const body = { rawText };
      if (getStrFlag(flags, "site")) body.siteId = getStrFlag(flags, "site");
      if (getStrFlag(flags, "conversation")) body.conversationId = getStrFlag(flags, "conversation");
      output(await apiRequest(flags, "POST", "/api/v1/leads/parse-preview", { body }), asJson);
      return;
    }
    if (sub === "export") {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, "site")) qs.set("siteId", getStrFlag(flags, "site"));
      if (getStrFlag(flags, "status")) qs.set("status", getStrFlag(flags, "status"));
      if (getStrFlag(flags, "intent")) qs.set("intentLevel", getStrFlag(flags, "intent"));
      if (getStrFlag(flags, "clean-status")) qs.set("cleanStatus", getStrFlag(flags, "clean-status"));
      if (getStrFlag(flags, "q")) qs.set("q", getStrFlag(flags, "q"));
      const suffix = qs.toString() ? `?${qs}` : "";
      const { buffer } = await apiDownloadBuffer(flags, `/api/v1/leads/export${suffix}`);
      const outPath = getStrFlag(flags, "out");
      if (outPath) {
        const resolved = path2.resolve(outPath);
        fs2.mkdirSync(path2.dirname(resolved), { recursive: true });
        fs2.writeFileSync(resolved, buffer);
        output({ ok: true, outPath: resolved, bytes: buffer.length }, asJson, `\u5DF2\u5BFC\u51FA\u7EBF\u7D22 CSV \u81F3 ${resolved}`);
      } else {
        process.stdout.write(buffer.toString("utf8"));
      }
      return;
    }
    if (sub === "create") {
      const siteId = getStrFlag(flags, "site");
      if (!siteId) fail("\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570 --site <siteId>", 2, asJson);
      const body = {
        siteId,
        captureChannel: getStrFlag(flags, "raw-text") ? "ai_paste" : "manual",
        useAiClean: flags["ai-clean"] !== void 0 ? getBoolFlag(flags, "ai-clean") : true
      };
      if (getStrFlag(flags, "phone")) body.phone = getStrFlag(flags, "phone");
      if (getStrFlag(flags, "wechat")) body.wechat = getStrFlag(flags, "wechat");
      if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
      if (getStrFlag(flags, "company")) body.company = getStrFlag(flags, "company");
      if (getStrFlag(flags, "email")) body.email = getStrFlag(flags, "email");
      if (getStrFlag(flags, "city")) body.city = getStrFlag(flags, "city");
      if (getStrFlag(flags, "budget")) body.budget = getStrFlag(flags, "budget");
      if (getStrFlag(flags, "intent-summary")) body.intentSummary = getStrFlag(flags, "intent-summary");
      if (getStrFlag(flags, "notes")) body.notes = getStrFlag(flags, "notes");
      if (getStrFlag(flags, "source-url")) body.sourceUrl = getStrFlag(flags, "source-url");
      if (getStrFlag(flags, "raw-text")) body.rawText = getStrFlag(flags, "raw-text");
      output(await apiRequest(flags, "POST", "/api/v1/leads", { body }), asJson);
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "status")) body.status = getStrFlag(flags, "status");
      if (getStrFlag(flags, "intent")) body.intentLevel = getStrFlag(flags, "intent");
      if (getStrFlag(flags, "owner")) body.ownerName = getStrFlag(flags, "owner");
      if (getStrFlag(flags, "notes")) body.notes = getStrFlag(flags, "notes");
      if (getStrFlag(flags, "phone")) body.phone = getStrFlag(flags, "phone");
      if (getStrFlag(flags, "wechat")) body.wechat = getStrFlag(flags, "wechat");
      if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
      if (getStrFlag(flags, "company")) body.company = getStrFlag(flags, "company");
      if (getStrFlag(flags, "email")) body.email = getStrFlag(flags, "email");
      if (getStrFlag(flags, "city")) body.city = getStrFlag(flags, "city");
      if (getStrFlag(flags, "budget")) body.budget = getStrFlag(flags, "budget");
      if (getStrFlag(flags, "intent-summary")) body.intentSummary = getStrFlag(flags, "intent-summary");
      if (getStrFlag(flags, "clean-status")) body.cleanStatus = getStrFlag(flags, "clean-status");
      if (getStrFlag(flags, "score")) body.leadScore = Number(getStrFlag(flags, "score"));
      if (getStrFlag(flags, "tags")) {
        body.tags = getStrFlag(flags, "tags").split(",").map((t) => t.trim()).filter(Boolean);
      }
      if (flags["next-follow-up"] !== void 0) {
        body.nextFollowUpAt = getStrFlag(flags, "next-follow-up") || null;
      }
      output(await apiRequest(flags, "PATCH", `/api/v1/leads/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "clean" && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/leads/${arg1}/clean`, { body: {} }), asJson);
      return;
    }
    if (sub === "batch-clean") {
      const body = {
        onlyPending: flags["only-pending"] !== void 0 ? getBoolFlag(flags, "only-pending") : true
      };
      if (getStrFlag(flags, "site")) body.siteId = getStrFlag(flags, "site");
      if (getStrFlag(flags, "ids")) {
        body.leadIds = getStrFlag(flags, "ids").split(",").map((s) => s.trim()).filter(Boolean);
      }
      output(await apiRequest(flags, "POST", "/api/v1/leads/batch-clean", { body }), asJson);
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/leads/${arg1}`), asJson);
      return;
    }
  }
  if (cmd === "keywords") {
    if (sub === "list") {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, "site")) qs.set("siteId", getStrFlag(flags, "site"));
      if (getStrFlag(flags, "scope-mode")) qs.set("scopeMode", getStrFlag(flags, "scope-mode"));
      if (getStrFlag(flags, "category")) qs.set("category", getStrFlag(flags, "category"));
      if (getStrFlag(flags, "priority")) qs.set("priority", getStrFlag(flags, "priority"));
      if (getStrFlag(flags, "coverage")) qs.set("coverage", getStrFlag(flags, "coverage"));
      if (getStrFlag(flags, "q")) qs.set("q", getStrFlag(flags, "q"));
      const suffix = qs.toString() ? `?${qs}` : "";
      output(await apiRequest(flags, "GET", `/api/v1/keywords${suffix}`), asJson);
      return;
    }
    if (sub === "create") {
      const keyword = getStrFlag(flags, "keyword") || arg1;
      if (!keyword) fail('\u8BF7\u63D0\u4F9B --keyword "<\u5173\u952E\u8BCD>"', 2, asJson);
      const synonymsRaw = getStrFlag(flags, "synonyms") || "";
      const synonyms = synonymsRaw.split(",").map((s) => s.trim()).filter(Boolean);
      output(
        await apiRequest(flags, "POST", "/api/v1/keywords", {
          body: {
            siteId: getStrFlag(flags, "site") || null,
            keyword,
            category: getStrFlag(flags, "category") || "\u4EA7\u54C1\u80FD\u529B",
            priority: getStrFlag(flags, "priority") || "medium",
            synonyms,
            intentHint: getStrFlag(flags, "intent-hint") || ""
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "batch-create") {
      let rawLines = getStrFlag(flags, "lines") || "";
      const fileFlag = getStrFlag(flags, "file");
      if (fileFlag) {
        if (!fs2.existsSync(fileFlag)) fail(`\u5173\u952E\u8BCD\u6587\u4EF6\u4E0D\u5B58\u5728: ${fileFlag}`, 2, asJson);
        rawLines = fs2.readFileSync(fileFlag, "utf8");
      }
      if (!rawLines.trim()) fail('\u8BF7\u901A\u8FC7 --lines "<\u6BCF\u884C\u4E00\u4E2A\u5173\u952E\u8BCD>" \u6216 --file <\u8DEF\u5F84> \u63D0\u4F9B\u5173\u952E\u8BCD\u5217\u8868', 2, asJson);
      output(
        await apiRequest(flags, "POST", "/api/v1/keywords/batch", {
          body: {
            siteId: getStrFlag(flags, "site") || null,
            category: getStrFlag(flags, "category") || "\u4EA7\u54C1\u80FD\u529B",
            priority: getStrFlag(flags, "priority") || "medium",
            rawLines
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "keyword")) body.keyword = getStrFlag(flags, "keyword");
      if (getStrFlag(flags, "category")) body.category = getStrFlag(flags, "category");
      if (getStrFlag(flags, "priority")) body.priority = getStrFlag(flags, "priority");
      if (flags["intent-hint"] !== void 0) body.intentHint = getStrFlag(flags, "intent-hint") || "";
      if (flags["enabled"] !== void 0) body.enabled = getBoolFlag(flags, "enabled");
      if (flags["synonyms"] !== void 0) {
        body.synonyms = (getStrFlag(flags, "synonyms") || "").split(",").map((s) => s.trim()).filter(Boolean);
      }
      if (flags["site"] !== void 0) {
        const rawSite = getStrFlag(flags, "site");
        body.siteId = !rawSite || rawSite === "global" || rawSite === "all" ? null : rawSite;
      }
      output(await apiRequest(flags, "PATCH", `/api/v1/keywords/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/keywords/${arg1}`), asJson);
      return;
    }
  }
  if (cmd === "faqs") {
    if (sub === "list") {
      const qs = new URLSearchParams();
      if (getStrFlag(flags, "site")) qs.set("siteId", getStrFlag(flags, "site"));
      if (getStrFlag(flags, "scope-mode")) qs.set("scopeMode", getStrFlag(flags, "scope-mode"));
      if (getStrFlag(flags, "status")) qs.set("status", getStrFlag(flags, "status"));
      if (getStrFlag(flags, "audience")) qs.set("audience", getStrFlag(flags, "audience"));
      if (getStrFlag(flags, "q")) qs.set("q", getStrFlag(flags, "q"));
      const suffix = qs.toString() ? `?${qs}` : "";
      output(await apiRequest(flags, "GET", `/api/v1/faqs${suffix}`), asJson);
      return;
    }
    if (sub === "get" && arg1) {
      output(await apiRequest(flags, "GET", `/api/v1/faqs/${arg1}`), asJson);
      return;
    }
    if (sub === "create") {
      const question = getStrFlag(flags, "question");
      const answerFile = getStrFlag(flags, "answer-file");
      const answerMd = answerFile ? fs2.readFileSync(answerFile, "utf8") : getStrFlag(flags, "answer");
      if (!question || !answerMd) fail("\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570 --question \u4E0E (--answer \u6216 --answer-file)", 2, asJson);
      const keywordsRaw = getStrFlag(flags, "keywords") || "";
      output(
        await apiRequest(flags, "POST", "/api/v1/faqs", {
          body: {
            siteId: getStrFlag(flags, "site") || null,
            slug: getStrFlag(flags, "slug"),
            question,
            answerMd,
            summary: getStrFlag(flags, "summary") || "",
            category: getStrFlag(flags, "category") || "\u5E38\u89C1\u95EE\u9898",
            keywords: keywordsRaw.split(",").map((s) => s.trim()).filter(Boolean),
            audience: getStrFlag(flags, "audience") || "public",
            status: getStrFlag(flags, "status") || "published"
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "question")) body.question = getStrFlag(flags, "question");
      if (getStrFlag(flags, "answer-file")) {
        body.answerMd = fs2.readFileSync(getStrFlag(flags, "answer-file"), "utf8");
      } else if (getStrFlag(flags, "answer")) {
        body.answerMd = getStrFlag(flags, "answer");
      }
      if (flags["summary"] !== void 0) body.summary = getStrFlag(flags, "summary") || "";
      if (getStrFlag(flags, "category")) body.category = getStrFlag(flags, "category");
      if (getStrFlag(flags, "slug")) body.slug = getStrFlag(flags, "slug");
      if (getStrFlag(flags, "audience")) body.audience = getStrFlag(flags, "audience");
      if (getStrFlag(flags, "status")) body.status = getStrFlag(flags, "status");
      if (getStrFlag(flags, "change-summary")) body.changeSummary = getStrFlag(flags, "change-summary");
      if (flags["keywords"] !== void 0) {
        body.keywords = (getStrFlag(flags, "keywords") || "").split(",").map((s) => s.trim()).filter(Boolean);
      }
      if (flags["site"] !== void 0) {
        const s = getStrFlag(flags, "site");
        body.siteId = !s || s === "global" || s === "all" ? null : s;
      }
      output(await apiRequest(flags, "PATCH", `/api/v1/faqs/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "export" && arg1) {
      const format = getStrFlag(flags, "format") || "md";
      const { buffer } = await apiDownloadBuffer(
        flags,
        `/api/v1/faqs/${arg1}/export?format=${encodeURIComponent(format)}`
      );
      const outPath = getStrFlag(flags, "out");
      if (outPath) {
        const resolved = path2.resolve(outPath);
        fs2.mkdirSync(path2.dirname(resolved), { recursive: true });
        fs2.writeFileSync(resolved, buffer);
        output({ ok: true, outPath: resolved, bytes: buffer.length }, asJson, `\u5DF2\u5BFC\u51FA FAQ \u81F3 ${resolved}`);
      } else {
        process.stdout.write(buffer.toString("utf8"));
      }
      return;
    }
    if (sub === "generate") {
      const convId = getStrFlag(flags, "conversation");
      const kwId = getStrFlag(flags, "keyword");
      const questionText = getStrFlag(flags, "question");
      if (convId) {
        output(await apiRequest(flags, "POST", `/api/v1/faqs/generate/from-conversation/${convId}`, { body: {} }), asJson);
        return;
      }
      if (kwId) {
        output(await apiRequest(flags, "POST", `/api/v1/faqs/generate/from-keyword/${kwId}`, { body: {} }), asJson);
        return;
      }
      if (questionText) {
        output(
          await apiRequest(flags, "POST", "/api/v1/faqs/generate/from-question", {
            body: { siteId: getStrFlag(flags, "site") || null, questionText }
          }),
          asJson
        );
        return;
      }
      fail('\u8BF7\u63D0\u4F9B --question "<\u95EE\u9898>"\u3001--conversation <id> \u6216 --keyword <id>', 2, asJson);
    }
    if (sub === "batch-generate") {
      const body = {
        limit: Number(getStrFlag(flags, "limit") || 20),
        force: getBoolFlag(flags, "force")
      };
      if (getStrFlag(flags, "site")) body.siteId = getStrFlag(flags, "site");
      output(await apiRequest(flags, "POST", "/api/v1/faqs/generate/batch", { body }), asJson);
      return;
    }
    if (sub === "reviews") {
      const site = getStrFlag(flags, "site");
      output(
        await apiRequest(
          flags,
          "GET",
          `/api/v1/faqs/reviews/pending${site ? `?siteId=${encodeURIComponent(site)}` : ""}`
        ),
        asJson
      );
      return;
    }
    if (sub === "revision") {
      const faqId = positionals[2];
      const revId = positionals[3];
      const action = getStrFlag(flags, "action") || positionals[4];
      if (!faqId || !revId || !["approve", "reject", "rollback"].includes(action || "")) {
        fail("\u7528\u6CD5: omnidesk faqs revision <faqId> <revId> --action approve|reject|rollback", 2, asJson);
      }
      output(
        await apiRequest(flags, "POST", `/api/v1/faqs/${faqId}/revisions/${revId}/${action}`, { body: {} }),
        asJson
      );
      return;
    }
    if ((sub === "publish" || sub === "archive") && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/faqs/${arg1}/${sub}`, { body: {} }), asJson);
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/faqs/${arg1}`), asJson);
      return;
    }
    if (sub === "config") {
      const action = positionals[2] || "get";
      if (action === "get") {
        output(await apiRequest(flags, "GET", "/api/v1/faqs/settings"), asJson);
        return;
      }
      if (action === "set") {
        const body = {};
        if (flags["module-enabled"] !== void 0) body.moduleEnabled = getBoolFlag(flags, "module-enabled");
        if (flags["hide-menu"] !== void 0) body.hideMenuWhenDisabled = getBoolFlag(flags, "hide-menu");
        if (flags["portal-enabled"] !== void 0) body.publicPortalEnabled = getBoolFlag(flags, "portal-enabled");
        if (flags["global-hub"] !== void 0) body.globalHubEnabled = getBoolFlag(flags, "global-hub");
        if (getStrFlag(flags, "disabled-action")) body.disabledPortalAction = getStrFlag(flags, "disabled-action");
        if (flags["redirect-url"] !== void 0) body.disabledRedirectUrl = getStrFlag(flags, "redirect-url") || "";
        if (getStrFlag(flags, "redirect-status")) body.disabledRedirectStatus = Number(getStrFlag(flags, "redirect-status"));
        if (getStrFlag(flags, "cname-target")) body.cnameTarget = getStrFlag(flags, "cname-target");
        if (getStrFlag(flags, "default-theme")) body.defaultThemeKey = getStrFlag(flags, "default-theme");
        if (flags["auto-trigger"] !== void 0) body.autoTriggerOnResolve = getBoolFlag(flags, "auto-trigger");
        if (flags["auto-publish"] !== void 0) body.autoPublishEnabled = getBoolFlag(flags, "auto-publish");
        if (getStrFlag(flags, "auto-confidence")) body.autoPublishConfidence = Number(getStrFlag(flags, "auto-confidence"));
        if (flags["require-review"] !== void 0) body.requireReviewForUpdates = getBoolFlag(flags, "require-review");
        if (getStrFlag(flags, "dup-threshold")) body.duplicateSimilarityThreshold = Number(getStrFlag(flags, "dup-threshold"));
        if (flags["sync-kb"] !== void 0) body.syncToKnowledgeBase = getBoolFlag(flags, "sync-kb");
        output(await apiRequest(flags, "PUT", "/api/v1/faqs/settings", { body }), asJson);
        return;
      }
    }
  }
  if (cmd === "faq-portal") {
    if (sub === "themes") {
      output(await apiRequest(flags, "GET", "/api/v1/releases/faq-portal/themes"), asJson);
      return;
    }
    if (sub === "pull") {
      const themeKey = (getStrFlag(flags, "theme") || "default").trim().toLowerCase();
      if (!isValidThemeKey(themeKey)) fail(`\u975E\u6CD5\u4E3B\u9898\u6807\u8BC6: ${themeKey}`, 2, asJson);
      const releaseNo = getStrFlag(flags, "release");
      const outDir = path2.resolve(getStrFlag(flags, "out") || `./faq-portal-${themeKey}`);
      const qs = new URLSearchParams({ theme: themeKey });
      if (releaseNo) qs.set("releaseNo", releaseNo);
      const { buffer: buf } = await apiDownloadBuffer(flags, `/api/v1/releases/faq-portal/export?${qs}`);
      const tmpTar = path2.join(os.tmpdir(), `omnidesk-pull-${themeKey}-${Date.now()}.tar.gz`);
      try {
        fs2.writeFileSync(tmpTar, buf);
        fs2.mkdirSync(outDir, { recursive: true });
        const extract = spawnSync("tar", ["-xzf", tmpTar, "-C", outDir], { stdio: "pipe" });
        if (extract.status !== 0) {
          fail(`\u89E3\u538B\u4E3B\u9898\u5305\u5931\u8D25: ${extract.stderr?.toString() || ""}`, 6, asJson);
        }
        const validation = validateFaqThemeDir(outDir, themeKey);
        output(
          {
            ok: true,
            themeKey,
            outDir,
            bytes: buf.length,
            validationOk: validation.ok,
            checkedPages: validation.checkedPages
          },
          asJson,
          `\u5DF2\u62C9\u53D6 FAQ \u524D\u53F0\u4E3B\u9898\u300C${themeKey}\u300D\u5230 ${outDir}\uFF08${(buf.length / 1024).toFixed(1)} KB\uFF09`
        );
        return;
      } finally {
        fs2.rmSync(tmpTar, { force: true });
      }
    }
    if (sub === "preview") {
      const dirArg = getStrFlag(flags, "dir");
      const themeKey = (getStrFlag(flags, "theme") || "default").trim().toLowerCase();
      const repoRoot = findRepoRoot();
      const themeDir = dirArg ? path2.resolve(dirArg) : repoRoot ? path2.join(repoRoot, "apps/faq-portal/themes", themeKey) : "";
      if (!themeDir || !fs2.existsSync(path2.join(themeDir, "layout.hbs"))) {
        fail("\u8BF7\u901A\u8FC7 --dir <\u4E3B\u9898\u76EE\u5F55> \u6307\u5B9A\u5305\u542B layout.hbs \u7684 FAQ \u4E3B\u9898\u76EE\u5F55", 2, asJson);
      }
      const port = Number(getStrFlag(flags, "port") || 4175);
      const useMock = getBoolFlag(flags, "mock");
      const siteId = getStrFlag(flags, "site");
      let contexts;
      if (useMock) {
        const mock = buildSmokeFixtures(themeKey, "LOCAL-MOCK");
        contexts = {
          ...mock,
          detailsBySlug: { [mock.detail.detail.slug]: mock.detail }
        };
      } else {
        try {
          const qs = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
          const snap = await apiRequest(
            flags,
            "GET",
            `/api/v1/faqs/portal-preview-data${qs}`
          );
          const fallback = buildSmokeFixtures(themeKey, "PREVIEW");
          contexts = {
            home: snap.contexts?.home || fallback.home,
            list: snap.contexts?.list || fallback.list,
            detail: snap.contexts?.detail || fallback.detail,
            detailsBySlug: snap.contexts?.detailsBySlug || { [fallback.detail.detail.slug]: fallback.detail },
            unavailable: snap.contexts?.unavailable || fallback.unavailable
          };
        } catch {
          console.error("[omnidesk] \u672A\u80FD\u62C9\u53D6\u8FDC\u7AEF\u771F\u5B9E\u6570\u636E\uFF0C\u81EA\u52A8\u56DE\u9000\u4E3A\u5185\u7F6E Mock \u9884\u89C8\u6570\u636E\u3002");
          const mock = buildSmokeFixtures(themeKey, "LOCAL-MOCK");
          contexts = { ...mock, detailsBySlug: { [mock.detail.detail.slug]: mock.detail } };
        }
      }
      const MIME = {
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".webp": "image/webp",
        ".ico": "image/x-icon",
        ".woff2": "font/woff2",
        ".json": "application/json; charset=utf-8"
      };
      const server = http.createServer((req, res) => {
        const parsedUrl = new URL(req.url || "/", `http://127.0.0.1:${port}`);
        const reqUrl = parsedUrl.pathname;
        if (reqUrl.startsWith("/faq-assets/")) {
          const parts = reqUrl.replace(/^\/faq-assets\/[^/]+\//, "");
          const filePath = path2.join(themeDir, "assets", parts);
          if (fs2.existsSync(filePath) && fs2.statSync(filePath).isFile()) {
            const ext = path2.extname(filePath).toLowerCase();
            res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
            fs2.createReadStream(filePath).pipe(res);
            return;
          }
          res.writeHead(404);
          res.end("Asset not found");
          return;
        }
        try {
          const bundle = compileThemeFromDir(themeDir);
          let html;
          if (reqUrl === "/unavailable") {
            html = renderThemePage(bundle, contexts.unavailable);
          } else if (reqUrl === "/list" || reqUrl.startsWith("/category/") || reqUrl.startsWith("/tag/")) {
            const cat = reqUrl.startsWith("/category/") ? decodeURIComponent(reqUrl.slice("/category/".length)) : parsedUrl.searchParams.get("category") || "";
            const tag = reqUrl.startsWith("/tag/") ? decodeURIComponent(reqUrl.slice("/tag/".length)) : parsedUrl.searchParams.get("tag") || "";
            const q = (parsedUrl.searchParams.get("q") || "").trim();
            const filteredItems = contexts.list.list.items.filter((item) => {
              if (cat && item.category !== cat) return false;
              if (tag && !item.keywords.includes(tag) && !item.question.includes(tag)) return false;
              if (q && !`${item.question} ${item.summary} ${item.keywords.join(" ")}`.toLowerCase().includes(q.toLowerCase())) {
                return false;
              }
              return true;
            });
            html = renderThemePage(bundle, {
              ...contexts.list,
              list: {
                ...contexts.list.list,
                activeCategory: cat,
                activeTag: tag,
                query: q,
                total: filteredItems.length,
                items: filteredItems,
                categories: contexts.list.list.categories.map((c) => ({ ...c, active: c.name === cat })),
                popularTags: contexts.list.list.popularTags.map((t) => ({ ...t, active: t.keyword === tag }))
              }
            });
          } else if (reqUrl.startsWith("/p/")) {
            const slug = decodeURIComponent(reqUrl.slice("/p/".length));
            const matchedDetail = contexts.detailsBySlug?.[slug] || contexts.detail || buildSmokeFixtures(themeKey).detail;
            html = renderThemePage(bundle, matchedDetail);
          } else {
            html = renderThemePage(bundle, contexts.home);
          }
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
          res.end(html);
        } catch (err) {
          res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(`\u6A21\u677F\u7F16\u8BD1/\u6E32\u67D3\u51FA\u9519:
${err instanceof Error ? err.message : String(err)}`);
        }
      });
      server.listen(port, "127.0.0.1", () => {
        console.log(`
[omnidesk] FAQ \u524D\u53F0\u70ED\u9884\u89C8\u5DF2\u542F\u52A8\uFF08\u4FEE\u6539\u6A21\u677F/CSS \u540E\u5237\u65B0\u6D4F\u89C8\u5668\u5373\u523B\u751F\u6548\uFF09:`);
        console.log(`  \u9996\u9875:   http://127.0.0.1:${port}/`);
        console.log(`  \u5217\u8868\u9875: http://127.0.0.1:${port}/list`);
        console.log(`  \u8BE6\u60C5\u9875: http://127.0.0.1:${port}/p/${contexts.detail?.detail.slug || "sample"}`);
        console.log(`  \u7EF4\u62A4\u9875: http://127.0.0.1:${port}/unavailable`);
        console.log(`  \u4E3B\u9898\u76EE\u5F55: ${themeDir}
  \u6309 Ctrl+C \u9000\u51FA\u9884\u89C8\u3002
`);
      });
      return;
    }
  }
  if (cmd === "users") {
    if (sub === "list") {
      output(await apiRequest(flags, "GET", "/api/v1/users"), asJson);
      return;
    }
    if (sub === "create") {
      const username = getStrFlag(flags, "username") || getStrFlag(flags, "email");
      const name = getStrFlag(flags, "name");
      const password = getStrFlag(flags, "password");
      if (!username || !name || !password) {
        fail("\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570 --username --name --password\uFF08\u5BC6\u7801\u81F3\u5C11 8 \u4F4D\uFF09", 2, asJson);
      }
      output(
        await apiRequest(flags, "POST", "/api/v1/users", {
          body: { username, name, password, role: getStrFlag(flags, "role") || "agent" }
        }),
        asJson
      );
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
      if (getStrFlag(flags, "role")) body.role = getStrFlag(flags, "role");
      if (getStrFlag(flags, "status")) body.status = getStrFlag(flags, "status");
      output(await apiRequest(flags, "PATCH", `/api/v1/users/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "reset-password" && arg1) {
      const newPassword = getStrFlag(flags, "password") || getStrFlag(flags, "new");
      if (!newPassword) fail('\u8BF7\u63D0\u4F9B --password "<\u65B0\u5BC6\u7801(\u81F3\u5C118\u4F4D)>"', 2, asJson);
      output(
        await apiRequest(flags, "POST", `/api/v1/users/${arg1}/reset-password`, {
          body: { newPassword }
        }),
        asJson
      );
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/users/${arg1}`), asJson);
      return;
    }
    if (sub === "logs" && arg1) {
      output(await apiRequest(flags, "GET", `/api/v1/users/${arg1}/logs`), asJson);
      return;
    }
  }
  if (cmd === "knowledge") {
    if (sub === "list") {
      const site = getStrFlag(flags, "site");
      const scopeMode = getStrFlag(flags, "scope-mode");
      const qs = new URLSearchParams();
      if (site) qs.set("siteId", site);
      if (scopeMode) qs.set("scopeMode", scopeMode);
      const suffix = qs.toString() ? `?${qs}` : "";
      output(await apiRequest(flags, "GET", `/api/v1/knowledge/sources${suffix}`), asJson);
      return;
    }
    if (sub === "create") {
      const title = getStrFlag(flags, "title");
      const content = getStrFlag(flags, "content");
      const sourceUrl = getStrFlag(flags, "url") || getStrFlag(flags, "source-url");
      const sitesRaw = getStrFlag(flags, "sites") || getStrFlag(flags, "site");
      if (!title) fail('\u8BF7\u63D0\u4F9B --title "<\u6807\u9898>"', 2, asJson);
      output(
        await apiRequest(flags, "POST", "/api/v1/knowledge/sources", {
          body: {
            title,
            type: getStrFlag(flags, "type") || (sourceUrl ? "sitemap" : "file"),
            sourceUrl,
            audience: getStrFlag(flags, "audience") || "public",
            siteIds: parseSiteIdsFlag(sitesRaw),
            content
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "upload" && arg1) {
      if (!fs2.existsSync(arg1)) fail(`\u6587\u4EF6\u4E0D\u5B58\u5728: ${arg1}`, 2, asJson);
      const buf = fs2.readFileSync(arg1);
      const form = new FormData();
      form.append("file", new Blob([buf]), path2.basename(arg1));
      if (getStrFlag(flags, "title")) form.append("title", getStrFlag(flags, "title"));
      if (getStrFlag(flags, "audience")) form.append("audience", getStrFlag(flags, "audience"));
      const sitesRaw = getStrFlag(flags, "sites") || getStrFlag(flags, "site");
      const siteIds = parseSiteIdsFlag(sitesRaw);
      if (siteIds.length > 0) form.append("siteIds", JSON.stringify(siteIds));
      output(await apiRequest(flags, "POST", "/api/v1/knowledge/sources/upload", { formData: form }), asJson);
      return;
    }
    if (sub === "scope" && arg1) {
      const sitesRaw = getStrFlag(flags, "sites") || getStrFlag(flags, "site") || "global";
      const siteIds = parseSiteIdsFlag(sitesRaw);
      output(
        await apiRequest(flags, "PATCH", `/api/v1/knowledge/sources/${arg1}/scope`, {
          body: { siteIds }
        }),
        asJson
      );
      return;
    }
    if (sub === "sync" && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/knowledge/sources/${arg1}/sync`, { body: {} }), asJson);
      return;
    }
    if (sub === "reindex") {
      const res = await apiRequest(flags, "POST", "/api/v1/knowledge/reindex", {
        body: {
          sourceId: getStrFlag(flags, "source"),
          siteId: getStrFlag(flags, "site")
        }
      });
      if (getBoolFlag(flags, "wait")) {
        output(await waitForJob(flags, res.job.id), asJson);
      } else {
        output(res, asJson);
      }
      return;
    }
    if (sub === "search" && arg1) {
      output(
        await apiRequest(flags, "POST", "/api/v1/knowledge/search", {
          body: {
            query: arg1,
            siteId: getStrFlag(flags, "site"),
            audience: getStrFlag(flags, "audience"),
            topK: Number(getStrFlag(flags, "top-k") || 5)
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/knowledge/sources/${arg1}`), asJson);
      return;
    }
  }
  if (cmd === "faq") {
    if (sub === "list") {
      const status = getStrFlag(flags, "status") || "all";
      const site = getStrFlag(flags, "site");
      const qs = new URLSearchParams({ status });
      if (site) qs.set("siteId", site);
      output(await apiRequest(flags, "GET", `/api/v1/faq/candidates?${qs}`), asJson);
      return;
    }
    if (sub === "generate") {
      const sourceId = getStrFlag(flags, "source") || arg1;
      if (!sourceId) fail("\u8BF7\u63D0\u4F9B --source <sourceId>", 2, asJson);
      const res = await apiRequest(flags, "POST", "/api/v1/faq/generate-from-source", {
        body: { sourceId, count: Number(getStrFlag(flags, "count") || 6) }
      });
      output(getBoolFlag(flags, "wait") ? await waitForJob(flags, res.job.id) : res, asJson);
      return;
    }
    if (sub === "mine") {
      const res = await apiRequest(flags, "POST", "/api/v1/faq/mine-from-conversations", {
        body: {
          days: Number(getStrFlag(flags, "days") || 14),
          maxItems: Number(getStrFlag(flags, "max") || 8),
          siteId: getStrFlag(flags, "site")
        }
      });
      output(getBoolFlag(flags, "wait") ? await waitForJob(flags, res.job.id) : res, asJson);
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "question")) body.question = getStrFlag(flags, "question");
      if (getStrFlag(flags, "answer")) body.answer = getStrFlag(flags, "answer");
      if (getStrFlag(flags, "audience")) body.audience = getStrFlag(flags, "audience");
      output(await apiRequest(flags, "PATCH", `/api/v1/faq/candidates/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "batch-publish") {
      const idsRaw = getStrFlag(flags, "ids");
      const body = {};
      if (idsRaw) body.ids = idsRaw.split(",").map((s) => s.trim()).filter(Boolean);
      if (getStrFlag(flags, "site")) body.siteId = getStrFlag(flags, "site");
      output(await apiRequest(flags, "POST", "/api/v1/faq/candidates/batch-publish", { body }), asJson);
      return;
    }
    if (["approve", "reject", "publish"].includes(sub || "") && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/faq/candidates/${arg1}/${sub}`, { body: {} }), asJson);
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/faq/candidates/${arg1}`), asJson);
      return;
    }
  }
  if (cmd === "ai") {
    if (sub === "providers") {
      const action = positionals[2];
      const pid = positionals[3];
      if (action === "list") {
        output(await apiRequest(flags, "GET", "/api/v1/ai/providers"), asJson);
        return;
      }
      if (action === "create") {
        const name = getStrFlag(flags, "name");
        const baseUrl = getStrFlag(flags, "base-url");
        const apiKey = getStrFlag(flags, "api-key");
        if (!name || !baseUrl || !apiKey) {
          fail("\u7F3A\u5C11\u53C2\u6570\uFF1A--name --base-url --api-key", 2, asJson);
        }
        const modelsRaw = getStrFlag(flags, "models") || "";
        const models = modelsRaw.split(",").map((s) => s.trim()).filter(Boolean).map((item) => {
          const [id, cap] = item.split(":");
          return { id, label: id, capabilities: [cap || "chat"] };
        });
        output(
          await apiRequest(flags, "POST", "/api/v1/ai/providers", {
            body: {
              name,
              providerType: getStrFlag(flags, "type") || "openai_compatible",
              baseUrl,
              apiKey,
              models,
              timeoutMs: getStrFlag(flags, "timeout") ? Number(getStrFlag(flags, "timeout")) : void 0,
              maxRetries: getStrFlag(flags, "max-retries") ? Number(getStrFlag(flags, "max-retries")) : void 0
            }
          }),
          asJson
        );
        return;
      }
      if (action === "update" && pid) {
        const body = {};
        if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
        if (getStrFlag(flags, "base-url")) body.baseUrl = getStrFlag(flags, "base-url");
        if (getStrFlag(flags, "api-key")) body.apiKey = getStrFlag(flags, "api-key");
        if (flags["enabled"] !== void 0) body.enabled = getBoolFlag(flags, "enabled");
        if (getStrFlag(flags, "timeout")) body.timeoutMs = Number(getStrFlag(flags, "timeout"));
        if (getStrFlag(flags, "max-retries")) body.maxRetries = Number(getStrFlag(flags, "max-retries"));
        if (flags["models"] !== void 0) {
          body.models = (getStrFlag(flags, "models") || "").split(",").map((s) => s.trim()).filter(Boolean).map((item) => {
            const [id, cap] = item.split(":");
            return { id, label: id, capabilities: [cap || "chat"] };
          });
        }
        output(await apiRequest(flags, "PATCH", `/api/v1/ai/providers/${pid}`, { body }), asJson);
        return;
      }
      if (action === "test" && pid) {
        output(
          await apiRequest(flags, "POST", `/api/v1/ai/providers/${pid}/test`, {
            body: { testModel: getStrFlag(flags, "model") }
          }),
          asJson
        );
        return;
      }
      if (action === "fetch-models" && pid) {
        output(await apiRequest(flags, "POST", `/api/v1/ai/providers/${pid}/fetch-models`, { body: {} }), asJson);
        return;
      }
      if (action === "delete" && pid) {
        output(await apiRequest(flags, "DELETE", `/api/v1/ai/providers/${pid}`), asJson);
        return;
      }
    }
    if (sub === "routes") {
      const action = positionals[2];
      if (action === "get" || !action) {
        const site = getStrFlag(flags, "site");
        output(
          await apiRequest(flags, "GET", `/api/v1/ai/routes${site ? `?siteId=${encodeURIComponent(site)}` : ""}`),
          asJson
        );
        return;
      }
      if (action === "set") {
        const scene = getStrFlag(flags, "scene");
        if (!scene) fail("\u7F3A\u5C11 --scene", 2, asJson);
        output(
          await apiRequest(flags, "PUT", `/api/v1/ai/routes/${scene}`, {
            body: {
              siteId: getStrFlag(flags, "site") || null,
              primaryProviderId: getStrFlag(flags, "provider") || void 0,
              primaryModel: getStrFlag(flags, "model") || void 0,
              fallbackProviderId: getStrFlag(flags, "fallback-provider") || void 0,
              fallbackModel: getStrFlag(flags, "fallback-model") || void 0,
              temperature: getStrFlag(flags, "temperature") ? Number(getStrFlag(flags, "temperature")) : void 0,
              maxTokens: getStrFlag(flags, "max-tokens") ? Number(getStrFlag(flags, "max-tokens")) : void 0,
              timeoutMs: getStrFlag(flags, "timeout") ? Number(getStrFlag(flags, "timeout")) : void 0,
              enabled: flags["enabled"] !== void 0 ? getBoolFlag(flags, "enabled") : void 0,
              dailyTokenLimit: getStrFlag(flags, "daily-token-limit") ? Number(getStrFlag(flags, "daily-token-limit")) : void 0
            }
          }),
          asJson
        );
        return;
      }
      if (action === "reset") {
        const scene = positionals[3] || getStrFlag(flags, "scene");
        const site = getStrFlag(flags, "site");
        if (!scene || !site) fail("\u8BF7\u63D0\u4F9B\u573A\u666F\u540D\u4E0E --site <siteId>: omnidesk ai routes reset <scene> --site <siteId>", 2, asJson);
        output(
          await apiRequest(flags, "DELETE", `/api/v1/ai/routes/${scene}?siteId=${encodeURIComponent(site)}`),
          asJson
        );
        return;
      }
    }
    if (sub === "policy") {
      const action = positionals[2] || "get";
      if (action === "get") {
        output(await apiRequest(flags, "GET", "/api/v1/ai/policy"), asJson);
        return;
      }
      if (action === "set") {
        const body = {};
        if (getStrFlag(flags, "router-model")) body.routerModel = getStrFlag(flags, "router-model");
        if (getStrFlag(flags, "reasoner-model")) body.reasonerModel = getStrFlag(flags, "reasoner-model");
        if (getStrFlag(flags, "confidence")) body.confidenceThreshold = Number(getStrFlag(flags, "confidence"));
        if (getStrFlag(flags, "refund-cap")) body.refundCapCny = Number(getStrFlag(flags, "refund-cap"));
        if (flags["supervisor"] !== void 0) body.supervisorEnabled = getBoolFlag(flags, "supervisor");
        output(await apiRequest(flags, "PATCH", "/api/v1/ai/policy", { body }), asJson);
        return;
      }
    }
    if (sub === "usage") {
      const range = getStrFlag(flags, "range") || "7d";
      const site = getStrFlag(flags, "site");
      const qs = new URLSearchParams({ range });
      if (site) qs.set("siteId", site);
      output(await apiRequest(flags, "GET", `/api/v1/ai/usage?${qs}`), asJson);
      return;
    }
  }
  if (cmd === "procedures") {
    if (sub === "list") {
      const site = getStrFlag(flags, "site");
      output(
        await apiRequest(flags, "GET", `/api/v1/procedures${site ? `?siteId=${encodeURIComponent(site)}` : ""}`),
        asJson
      );
      return;
    }
    if (sub === "create") {
      const name = getStrFlag(flags, "name");
      const triggerDesc = getStrFlag(flags, "trigger");
      const stepsFile = getStrFlag(flags, "steps-file");
      const stepsMd = stepsFile ? fs2.readFileSync(stepsFile, "utf8") : getStrFlag(flags, "steps");
      if (!name || !triggerDesc || !stepsMd) {
        fail('\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570: --name "<\u540D\u79F0>" --trigger "<\u89E6\u53D1\u63CF\u8FF0>" (--steps "<\u6B65\u9AA4Markdown>" \u6216 --steps-file <\u8DEF\u5F84>)', 2, asJson);
      }
      const sitesRaw = getStrFlag(flags, "sites") || getStrFlag(flags, "site");
      const toolsRaw = getStrFlag(flags, "tools") || "";
      output(
        await apiRequest(flags, "POST", "/api/v1/procedures", {
          body: {
            name,
            siteIds: parseSiteIdsFlag(sitesRaw),
            requireAuth: getBoolFlag(flags, "require-auth"),
            triggerDesc,
            stepsMd,
            guardrailSummary: getStrFlag(flags, "guardrail") || "\u9AD8\u5371\u52A8\u4F5C\u6216\u4F4E\u7F6E\u4FE1\u5EA6\u5F3A\u5236\u8F6C\u4EBA\u5DE5\u5BA1\u6279",
            toolNames: toolsRaw.split(",").map((t) => t.trim()).filter(Boolean)
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
      if (getStrFlag(flags, "trigger")) body.triggerDesc = getStrFlag(flags, "trigger");
      if (getStrFlag(flags, "steps-file")) {
        body.stepsMd = fs2.readFileSync(getStrFlag(flags, "steps-file"), "utf8");
      } else if (getStrFlag(flags, "steps")) {
        body.stepsMd = getStrFlag(flags, "steps");
      }
      if (getStrFlag(flags, "guardrail")) body.guardrailSummary = getStrFlag(flags, "guardrail");
      if (flags["require-auth"] !== void 0) body.requireAuth = getBoolFlag(flags, "require-auth");
      if (flags["enabled"] !== void 0) body.enabled = getBoolFlag(flags, "enabled");
      if (flags["sites"] !== void 0 || flags["site"] !== void 0) {
        body.siteIds = parseSiteIdsFlag(getStrFlag(flags, "sites") || getStrFlag(flags, "site"));
      }
      output(await apiRequest(flags, "PATCH", `/api/v1/procedures/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "toggle" && arg1) {
      const list = await apiRequest(
        flags,
        "GET",
        "/api/v1/procedures"
      );
      const found = list.items.find((p) => p.id === arg1);
      if (!found) fail(`\u6D41\u7A0B\u4E0D\u5B58\u5728: ${arg1}`, 2, asJson);
      output(
        await apiRequest(flags, "PATCH", `/api/v1/procedures/${arg1}`, {
          body: { enabled: !found.enabled }
        }),
        asJson
      );
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/procedures/${arg1}`), asJson);
      return;
    }
  }
  if (cmd === "connectors") {
    if (sub === "list") {
      const site = getStrFlag(flags, "site");
      output(
        await apiRequest(flags, "GET", `/api/v1/connectors${site ? `?siteId=${encodeURIComponent(site)}` : ""}`),
        asJson
      );
      return;
    }
    if (sub === "create") {
      const name = getStrFlag(flags, "name");
      const type = getStrFlag(flags, "type") || "rest";
      const endpoint = getStrFlag(flags, "endpoint");
      if (!name || !endpoint) fail('\u7F3A\u5C11\u5FC5\u586B\u53C2\u6570: --name "<\u8FDE\u63A5\u5668\u540D\u79F0>" --endpoint "<URL>" [--type mcp|rest]', 2, asJson);
      const sitesRaw = getStrFlag(flags, "sites") || getStrFlag(flags, "site");
      output(
        await apiRequest(flags, "POST", "/api/v1/connectors", {
          body: {
            name,
            type,
            endpoint,
            authConfig: getStrFlag(flags, "auth-config") || "API Key",
            description: getStrFlag(flags, "desc") || "",
            timeoutMs: Number(getStrFlag(flags, "timeout") || 1e4),
            siteIds: parseSiteIdsFlag(sitesRaw)
          }
        }),
        asJson
      );
      return;
    }
    if (sub === "update" && arg1) {
      const body = {};
      if (getStrFlag(flags, "name")) body.name = getStrFlag(flags, "name");
      if (getStrFlag(flags, "endpoint")) body.endpoint = getStrFlag(flags, "endpoint");
      if (getStrFlag(flags, "auth-config")) body.authConfig = getStrFlag(flags, "auth-config");
      if (flags["desc"] !== void 0) body.description = getStrFlag(flags, "desc") || "";
      if (getStrFlag(flags, "timeout")) body.timeoutMs = Number(getStrFlag(flags, "timeout"));
      if (flags["enabled"] !== void 0) body.enabled = getBoolFlag(flags, "enabled");
      if (flags["sites"] !== void 0 || flags["site"] !== void 0) {
        body.siteIds = parseSiteIdsFlag(getStrFlag(flags, "sites") || getStrFlag(flags, "site"));
      }
      output(await apiRequest(flags, "PATCH", `/api/v1/connectors/${arg1}`, { body }), asJson);
      return;
    }
    if (sub === "test" && arg1) {
      output(await apiRequest(flags, "POST", `/api/v1/connectors/${arg1}/test`, { body: {} }), asJson);
      return;
    }
    if (sub === "delete" && arg1) {
      output(await apiRequest(flags, "DELETE", `/api/v1/connectors/${arg1}`), asJson);
      return;
    }
  }
  if (cmd === "qa") {
    const site = getStrFlag(flags, "site");
    const siteSuffix = site ? `?siteId=${encodeURIComponent(site)}` : "";
    if (sub === "list" || sub === "summary" || !sub) {
      output(await apiRequest(flags, "GET", `/api/v1/analytics/qa${siteSuffix}`), asJson);
      return;
    }
    if (sub === "gaps") {
      output(await apiRequest(flags, "GET", `/api/v1/analytics/gaps${siteSuffix}`), asJson);
      return;
    }
    if (sub === "run") {
      const res = await apiRequest(flags, "POST", "/api/v1/analytics/run-batch", {
        body: { limit: Number(getStrFlag(flags, "limit") || 20), ...site ? { siteId: site } : {} }
      });
      output(getBoolFlag(flags, "wait") ? await waitForJob(flags, res.job.id) : res, asJson);
      return;
    }
  }
  if (cmd === "jobs") {
    if (sub === "list") {
      output(await apiRequest(flags, "GET", "/api/v1/jobs"), asJson);
      return;
    }
    if (sub === "get" && arg1) {
      output(await apiRequest(flags, "GET", `/api/v1/jobs/${arg1}`), asJson);
      return;
    }
    if (sub === "watch" && arg1) {
      output(await waitForJob(flags, arg1), asJson);
      return;
    }
  }
  if (cmd === "audit") {
    const limit = getStrFlag(flags, "limit") || "50";
    output(await apiRequest(flags, "GET", `/api/v1/audit?limit=${encodeURIComponent(limit)}`), asJson);
    return;
  }
  if (cmd === "web") {
    const rawTarget = getStrFlag(flags, "target") || "console";
    const target = rawTarget === "widget" ? "widget" : rawTarget === "faq-portal" ? "faq-portal" : "console";
    const themeKey = target === "faq-portal" ? (getStrFlag(flags, "theme") || "default").trim().toLowerCase() : "default";
    if (target === "faq-portal" && !isValidThemeKey(themeKey)) {
      fail(`\u975E\u6CD5\u4E3B\u9898\u6807\u8BC6 --theme ${themeKey}\uFF08\u4EC5\u5141\u8BB8\u5C0F\u5199\u5B57\u6BCD\u3001\u6570\u5B57\u548C\u77ED\u6A2A\u7EBF\uFF09`, 2, asJson);
    }
    if (sub === "pull") {
      const releaseNo = getStrFlag(flags, "release");
      const outDir = path2.resolve(
        getStrFlag(flags, "out") || `./${target}${target === "faq-portal" ? `-${themeKey}` : "-bundle"}`
      );
      const qs = new URLSearchParams({ target, theme: themeKey });
      if (releaseNo) qs.set("releaseNo", releaseNo);
      const { buffer: buf } = await apiDownloadBuffer(flags, `/api/v1/releases/export?${qs}`);
      const tmpTar = path2.join(os.tmpdir(), `omnidesk-webpull-${target}-${Date.now()}.tar.gz`);
      try {
        fs2.writeFileSync(tmpTar, buf);
        fs2.mkdirSync(outDir, { recursive: true });
        const extract = spawnSync("tar", ["-xzf", tmpTar, "-C", outDir], { stdio: "pipe" });
        if (extract.status !== 0) {
          fail(`\u89E3\u538B\u4EA7\u7269\u5305\u5931\u8D25: ${extract.stderr?.toString() || ""}`, 6, asJson);
        }
        output(
          {
            ok: true,
            target,
            themeKey,
            releaseNo: releaseNo || "current",
            outDir,
            bytes: buf.length
          },
          asJson,
          `\u5DF2\u62C9\u53D6 ${target}${target === "faq-portal" ? `(${themeKey})` : ""} \u7EBF\u4E0A\u9875\u9762\u5305\u5230 ${outDir} (${(buf.length / 1024).toFixed(1)} KB)`
        );
        return;
      } finally {
        fs2.rmSync(tmpTar, { force: true });
      }
    }
    if (sub === "releases") {
      const qs = new URLSearchParams({ target });
      if (target === "faq-portal" && getStrFlag(flags, "theme")) qs.set("theme", themeKey);
      output(await apiRequest(flags, "GET", `/api/v1/releases?${qs}`), asJson);
      return;
    }
    if (sub === "current") {
      output(await apiRequest(flags, "GET", "/api/v1/releases/current", { requireAuth: false }), asJson);
      return;
    }
    if (sub === "rollback") {
      if (!arg1) fail("\u8BF7\u63D0\u4F9B\u53D1\u5E03\u7248\u672C\u53F7: omnidesk web rollback <releaseNo>", 2, asJson);
      const res = await apiRequest(flags, "POST", `/api/v1/releases/${arg1}/rollback`, { body: {} });
      output(res, asJson, `\u5DF2\u6210\u529F\u56DE\u6EDA\u81F3 ${arg1}`);
      return;
    }
    if (sub === "build" || sub === "deploy") {
      const customDirFlag = getStrFlag(flags, "dir");
      const repoRoot = findRepoRoot(customDirFlag || process.cwd());
      let distDir = "";
      let requiredEntry = "index.html";
      if (target === "faq-portal") {
        requiredEntry = "layout.hbs";
        if (customDirFlag && fs2.existsSync(path2.join(path2.resolve(customDirFlag), "layout.hbs"))) {
          distDir = path2.resolve(customDirFlag);
        } else {
          if (!repoRoot) {
            fail("\u672A\u68C0\u6D4B\u5230 AIChat \u4ED3\u5E93\u76EE\u5F55\uFF1B\u5916\u90E8\u673A\u5668\u8BF7\u901A\u8FC7 --dir <\u4E3B\u9898\u76EE\u5F55> \u6307\u5B9A FAQ \u4E3B\u9898\u76EE\u5F55", 6, asJson);
          }
          if (!getBoolFlag(flags, "skip-build") && fs2.existsSync(path2.join(repoRoot, "apps/faq-portal/package.json"))) {
            if (!asJson) console.log("[omnidesk] \u6B63\u5728\u6267\u884C npm run build:faq-portal...");
            const buildProc = spawnSync("npm", ["run", "build:faq-portal"], {
              cwd: repoRoot,
              stdio: asJson ? "pipe" : "inherit"
            });
            if (buildProc.status !== 0) {
              fail("\u672C\u5730\u6784\u5EFA\u5931\u8D25 (npm run build:faq-portal)", 6, asJson);
            }
          }
          const builtCandidate = path2.join(repoRoot, "apps/faq-portal/dist/themes", themeKey);
          const srcCandidate = path2.join(repoRoot, "apps/faq-portal/themes", themeKey);
          distDir = fs2.existsSync(path2.join(builtCandidate, "layout.hbs")) ? builtCandidate : srcCandidate;
        }
        const validation = validateFaqThemeDir(distDir, themeKey);
        if (!validation.ok) {
          fail(`FAQ \u4E3B\u9898\u5951\u7EA6\u4E0E\u8BD5\u6E32\u67D3\u9884\u68C0\u672A\u901A\u8FC7: ${validation.errors.join(" | ")}`, 6, asJson);
        }
      } else {
        requiredEntry = target === "widget" ? "omnidesk.js" : "index.html";
        if (customDirFlag && fs2.existsSync(path2.join(path2.resolve(customDirFlag), requiredEntry))) {
          distDir = path2.resolve(customDirFlag);
        } else {
          if (!repoRoot) {
            fail(
              `\u672A\u68C0\u6D4B\u5230\u6E90\u7801\u4ED3\u5E93\u4E14\u6307\u5B9A\u76EE\u5F55\u4E0D\u542B ${requiredEntry}\uFF1B\u53EF\u5148\u6267\u884C omnidesk system pull --out ./src \u62C9\u53D6\u6E90\u7801\uFF0C\u6216\u901A\u8FC7 --dir <\u4EA7\u7269\u76EE\u5F55> \u6307\u5B9A\u5305\u542B ${requiredEntry} \u7684\u76EE\u5F55`,
              6,
              asJson
            );
          }
          const workspaceScript = target === "widget" ? "build:widget" : "build:console";
          distDir = path2.join(repoRoot, "apps", target, "dist");
          if (!getBoolFlag(flags, "skip-build")) {
            if (!asJson) console.log(`[omnidesk] \u6B63\u5728\u6267\u884C npm run ${workspaceScript}...`);
            const buildProc = spawnSync("npm", ["run", workspaceScript], {
              cwd: repoRoot,
              stdio: asJson ? "pipe" : "inherit"
            });
            if (buildProc.status !== 0) {
              fail(`\u672C\u5730\u6784\u5EFA\u5931\u8D25 (npm run ${workspaceScript})`, 6, asJson);
            }
          }
        }
      }
      let gitCommit = "";
      let gitDirty = false;
      if (repoRoot) {
        try {
          gitCommit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
            cwd: repoRoot,
            stdio: ["ignore", "pipe", "ignore"]
          }).toString().trim();
          gitDirty = execFileSync("git", ["status", "--porcelain"], {
            cwd: repoRoot,
            stdio: ["ignore", "pipe", "ignore"]
          }).toString().trim().length > 0;
        } catch {
        }
      }
      if (!fs2.existsSync(path2.join(distDir, requiredEntry))) {
        fail(`\u6784\u5EFA\u4EA7\u7269\u7F3A\u5C11\u5165\u53E3\u6587\u4EF6: ${path2.join(distDir, requiredEntry)}`, 6, asJson);
      }
      const stats = collectFilesStats(distDir);
      if (sub === "build") {
        output({ ok: true, target, themeKey, distDir, ...stats, gitCommit, gitDirty }, asJson);
        return;
      }
      const tmpTar = path2.join(os.tmpdir(), `omnidesk-${target}-${themeKey}-${Date.now()}.tar.gz`);
      try {
        const tarArgs = [
          "--exclude=.DS_Store",
          "--exclude=._*",
          "--exclude=.git",
          "--exclude=Thumbs.db",
          "--exclude=release-meta.json",
          "-czf",
          tmpTar,
          "-C",
          distDir,
          "."
        ];
        const tarRes = spawnSync("tar", tarArgs, {
          env: { ...process.env, COPYFILE_DISABLE: "1" },
          stdio: "pipe"
        });
        if (tarRes.status !== 0) {
          fail(`\u6253\u5305 tar.gz \u5931\u8D25: ${tarRes.stderr?.toString() || ""}`, 6, asJson);
        }
        const tarBuf = fs2.readFileSync(tmpTar);
        const sha256 = crypto.createHash("sha256").update(tarBuf).digest("hex");
        if (getBoolFlag(flags, "dry-run")) {
          output(
            {
              ok: true,
              dryRun: true,
              target,
              themeKey,
              distDir,
              ...stats,
              bundleBytes: tarBuf.length,
              sha256,
              gitCommit,
              gitDirty
            },
            asJson,
            `[dry-run] \u6821\u9A8C\u901A\u8FC7: ${target}${target === "faq-portal" ? `(${themeKey})` : ""} (${stats.fileCount} \u6587\u4EF6, ${(tarBuf.length / 1024).toFixed(1)} KB, sha256=${sha256.slice(0, 12)}...)`
          );
          return;
        }
        const note = getStrFlag(flags, "note") || `CLI ${target}${target === "faq-portal" ? `(${themeKey})` : ""} \u53D1\u5E03 (${gitCommit || "local"})`;
        const form = new FormData();
        form.append("bundle", new Blob([tarBuf], { type: "application/gzip" }), `${target}-${themeKey}.tar.gz`);
        form.append("target", target);
        if (target === "faq-portal") form.append("themeKey", themeKey);
        form.append("note", note);
        form.append("sha256", sha256);
        if (gitCommit) form.append("gitCommit", gitCommit);
        const deployRes = await apiRequest(
          flags,
          "POST",
          "/api/v1/releases/deploy",
          { formData: form }
        );
        const { serverUrl } = resolveProfile(flags);
        const verifyPath = target === "widget" ? "/widget/release-meta.json" : target === "faq-portal" ? `/faq-assets/${themeKey}/release-meta.json` : "/release-meta.json";
        let liveVerified = false;
        try {
          const checkRes = await fetch(`${serverUrl}${verifyPath}?t=${Date.now()}`);
          if (checkRes.ok) {
            const liveMeta = await checkRes.json();
            liveVerified = liveMeta.releaseNo === deployRes.release?.releaseNo;
          }
        } catch {
        }
        output(
          { ...deployRes, liveVerified, gitDirty },
          asJson,
          `\u53D1\u5E03\u6210\u529F\uFF01\u7248\u672C\u53F7: ${deployRes.release?.releaseNo} | SHA-256: ${sha256.slice(0, 12)}... | \u7EBF\u4E0A\u6821\u9A8C: ${liveVerified ? "\u5DF2\u5373\u65F6\u751F\u6548" : "\u5DF2\u5207\u6362(\u5F85\u7F51\u5173\u6838\u9A8C)"}`
        );
        return;
      } finally {
        fs2.rmSync(tmpTar, { force: true });
      }
    }
  }
  if (cmd === "system") {
    if (sub === "status" || !sub) {
      output(await apiRequest(flags, "GET", "/api/v1/system/status"), asJson);
      return;
    }
    if (sub === "releases") {
      output(await apiRequest(flags, "GET", "/api/v1/releases?target=system"), asJson);
      return;
    }
    if (sub === "pull") {
      const outDir = path2.resolve(getStrFlag(flags, "out") || "./omnidesk-source");
      const { buffer: buf, headers } = await apiDownloadBuffer(flags, "/api/v1/system/source-export");
      const tmpTar = path2.join(os.tmpdir(), `omnidesk-syspull-${Date.now()}.tar.gz`);
      try {
        fs2.writeFileSync(tmpTar, buf);
        fs2.mkdirSync(outDir, { recursive: true });
        const extract = spawnSync("tar", ["-xzf", tmpTar, "-C", outDir], { stdio: "pipe" });
        if (extract.status !== 0) {
          fail(`\u89E3\u538B\u9879\u76EE\u6E90\u7801\u5931\u8D25: ${extract.stderr?.toString() || ""}`, 6, asJson);
        }
        const sha256 = headers.get("x-source-sha256") || crypto.createHash("sha256").update(buf).digest("hex");
        const fileCount = Number(headers.get("x-source-file-count") || 0);
        output(
          {
            ok: true,
            outDir,
            bytes: buf.length,
            fileCount,
            sha256
          },
          asJson,
          `\u5DF2\u4ECE\u7EBF\u4E0A\u62C9\u53D6\u8131\u654F\u5B8C\u6574\u7CFB\u7EDF\u6E90\u7801\u81F3 ${outDir} (${fileCount || "?"} \u6587\u4EF6, ${(buf.length / 1024).toFixed(1)} KB)`
        );
        return;
      } finally {
        fs2.rmSync(tmpTar, { force: true });
      }
    }
    if (sub === "deploy") {
      const dirArg = getStrFlag(flags, "dir");
      const repoRoot = findRepoRoot(dirArg ? path2.resolve(dirArg) : process.cwd());
      if (!repoRoot || !fs2.existsSync(path2.join(repoRoot, "apps/api/package.json"))) {
        fail("\u672A\u627E\u5230\u6709\u6548\u7684 AIChat \u6E90\u7801\u6839\u76EE\u5F55\uFF08\u53EF\u901A\u8FC7 --dir <\u6E90\u7801\u76EE\u5F55> \u6307\u5B9A\uFF0C\u6216\u5148\u6267\u884C omnidesk system pull\uFF09", 6, asJson);
      }
      if (!getBoolFlag(flags, "skip-typecheck") && fs2.existsSync(path2.join(repoRoot, "node_modules"))) {
        if (!asJson) console.log("[omnidesk] \u6B63\u5728\u6267\u884C\u672C\u5730 TypeScript \u7C7B\u578B\u9884\u68C0 (npm run typecheck)...");
        const tc = spawnSync("npm", ["run", "typecheck"], {
          cwd: repoRoot,
          stdio: asJson ? "pipe" : "inherit"
        });
        if (tc.status !== 0) {
          fail(`\u672C\u5730\u7C7B\u578B\u9884\u68C0\u672A\u901A\u8FC7 (npm run typecheck): ${tc.stderr?.toString() || ""}`, 6, asJson);
        }
      }
      const { relFiles, totalBytes } = collectCleanSourceFiles(repoRoot);
      if (relFiles.length === 0) {
        fail("\u672A\u80FD\u6536\u96C6\u5230\u6709\u6548\u9879\u76EE\u6E90\u7801\u6587\u4EF6", 6, asJson);
      }
      let gitCommit = "";
      let gitDirty = false;
      try {
        gitCommit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
          cwd: repoRoot,
          stdio: ["ignore", "pipe", "ignore"]
        }).toString().trim();
        gitDirty = execFileSync("git", ["status", "--porcelain"], {
          cwd: repoRoot,
          stdio: ["ignore", "pipe", "ignore"]
        }).toString().trim().length > 0;
      } catch {
      }
      const tmpBase = path2.join(os.tmpdir(), `omnidesk-syspack-${Date.now()}`);
      const listFile = `${tmpBase}.list`;
      const tmpTar = `${tmpBase}.tar.gz`;
      try {
        fs2.writeFileSync(listFile, relFiles.join("\n") + "\n");
        const tarRes = spawnSync("tar", ["-czf", tmpTar, "-C", repoRoot, "-T", listFile], {
          env: { ...process.env, COPYFILE_DISABLE: "1" },
          stdio: "pipe"
        });
        if (tarRes.status !== 0) {
          fail(`\u6253\u5305\u7CFB\u7EDF\u6E90\u7801\u5931\u8D25: ${tarRes.stderr?.toString() || ""}`, 6, asJson);
        }
        const tarBuf = fs2.readFileSync(tmpTar);
        const sha256 = crypto.createHash("sha256").update(tarBuf).digest("hex");
        if (getBoolFlag(flags, "dry-run")) {
          output(
            {
              ok: true,
              dryRun: true,
              target: "system",
              repoRoot,
              fileCount: relFiles.length,
              totalBytes,
              bundleBytes: tarBuf.length,
              sha256,
              gitCommit,
              gitDirty
            },
            asJson,
            `[dry-run] \u5168\u6808\u7CFB\u7EDF\u4EE3\u7801\u9884\u68C0\u901A\u8FC7: ${relFiles.length} \u6587\u4EF6 (${(tarBuf.length / 1024).toFixed(1)} KB, sha256=${sha256.slice(0, 12)}...)`
          );
          return;
        }
        const withWeb = flags["with-web"] !== void 0 ? getBoolFlag(flags, "with-web") : true;
        const shouldRestart = flags["restart"] !== void 0 ? getBoolFlag(flags, "restart") : true;
        const note = getStrFlag(flags, "note") || `CLI \u5168\u6808\u4EE3\u7801\u5728\u7EBF\u66F4\u65B0 (${gitCommit || "local"})`;
        if (!asJson) {
          console.log(`[omnidesk] \u6B63\u5728\u4E0A\u4F20\u6E90\u7801\u5305 (${(tarBuf.length / 1024).toFixed(1)} KB) \u5E76\u5728\u670D\u52A1\u7AEF\u6267\u884C\u70ED\u7F16\u8BD1...`);
        }
        const form = new FormData();
        form.append("bundle", new Blob([tarBuf], { type: "application/gzip" }), "omnidesk-system.tar.gz");
        form.append("note", note);
        form.append("sha256", sha256);
        form.append("withWeb", String(withWeb));
        form.append("restart", String(shouldRestart));
        if (gitCommit) form.append("gitCommit", gitCommit);
        const deployRes = await apiRequest(flags, "POST", "/api/v1/system/deploy", { formData: form });
        let postRestart = {
          healthy: true,
          releaseVerified: true
        };
        if (deployRes.restarting) {
          if (!asJson) console.log("[omnidesk] \u670D\u52A1\u7AEF\u7F16\u8BD1\u5B8C\u6210\uFF0C\u6B63\u5728\u7B49\u5F85\u8FDB\u7A0B\u5E73\u6ED1\u91CD\u542F\u4E0E\u5065\u5EB7\u6838\u9A8C...");
          postRestart = await waitForSystemRestart(flags, deployRes.release?.releaseNo);
        }
        output(
          {
            ...deployRes,
            healthVerified: postRestart.healthy,
            releaseVerified: postRestart.releaseVerified,
            newPid: postRestart.pid,
            gitDirty
          },
          asJson,
          `\u5168\u6808\u7CFB\u7EDF\u4EE3\u7801\u53D1\u5E03\u6210\u529F\uFF01\u7248\u672C\u53F7: ${deployRes.release?.releaseNo} | \u91CD\u542F\u5065\u5EB7\u6838\u9A8C: ${postRestart.healthy ? "\u670D\u52A1\u5728\u7EBF\u6B63\u5E38" : "\u91CD\u542F\u4E2D(\u8BF7\u7A0D\u540E\u68C0\u67E5 health)"}${postRestart.pid ? ` (PID: ${postRestart.pid})` : ""}`
        );
        return;
      } finally {
        fs2.rmSync(listFile, { force: true });
        fs2.rmSync(tmpTar, { force: true });
      }
    }
    if (sub === "rollback") {
      if (!arg1) fail("\u8BF7\u63D0\u4F9B\u7CFB\u7EDF\u53D1\u5E03\u53F7: omnidesk system rollback <SYS-YYYYMMDD-NNN>", 2, asJson);
      const withWeb = flags["with-web"] !== void 0 ? getBoolFlag(flags, "with-web") : true;
      const shouldRestart = flags["restart"] !== void 0 ? getBoolFlag(flags, "restart") : true;
      if (!asJson) console.log(`[omnidesk] \u6B63\u5728\u670D\u52A1\u7AEF\u6062\u590D\u5386\u53F2\u6E90\u7801\u5FEB\u7167 ${arg1} \u5E76\u91CD\u65B0\u7F16\u8BD1...`);
      const rbRes = await apiRequest(flags, "POST", `/api/v1/system/${encodeURIComponent(arg1)}/rollback`, {
        body: { withWeb, restart: shouldRestart }
      });
      let postRestart = {
        healthy: true,
        releaseVerified: true
      };
      if (rbRes.restarting) {
        postRestart = await waitForSystemRestart(flags, arg1);
      }
      output(
        { ...rbRes, healthVerified: postRestart.healthy, releaseVerified: postRestart.releaseVerified },
        asJson,
        `\u5DF2\u6210\u529F\u56DE\u6EDA\u7CFB\u7EDF\u4EE3\u7801\u81F3 ${arg1} | \u5065\u5EB7\u6838\u9A8C: ${postRestart.healthy ? "\u670D\u52A1\u5728\u7EBF\u6B63\u5E38" : "\u91CD\u542F\u4E2D"}`
      );
      return;
    }
  }
  fail(`\u672A\u77E5\u547D\u4EE4: ${positionals.join(" ")}\uFF08\u8FD0\u884C omnidesk --help \u67E5\u770B\u5E2E\u52A9\uFF09`, 2, asJson);
}
main().catch((err) => {
  console.error("[omnidesk] \u672A\u6355\u83B7\u5F02\u5E38:", err instanceof Error ? err.message : String(err));
  process.exit(5);
});
