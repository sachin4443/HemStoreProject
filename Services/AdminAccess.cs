using System.Text.Json;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Caching.Memory;

namespace HemStore.Services
{
    /// <summary>
    /// What each admin may do. Every admin screen (menu) is a module; each module has the actions that
    /// make sense for it: view, add, edit, delete, export (Excel). A "full access" admin may do everything.
    /// The rights are stored per admin in admins.permissions as JSON: {"vendors": ["view", "edit"], ...}.
    /// </summary>
    public static class Perms
    {
        public const string View = "view", Add = "add", Edit = "edit", Delete = "delete", Export = "export";
        public static readonly string[] AllActions = { View, Add, Edit, Delete, Export };

        public record Module(string Key, string Name, string Group, string[] Actions, string Hint);

        /// <summary>The admin menus, in menu order. The key is the screen's address without "a-".</summary>
        public static readonly Module[] Modules =
        {
            new("dash", "Store Dashboard", "Overview", new[] { View }, "Totals and the to-do list"),
            new("reports", "Reports & Analytics", "Overview", new[] { View, Export }, "All reports; Export = download any report in Excel"),
            new("points", "Points Configuration", "Points", new[] { View, Edit }, "Edit = change the value of a point and store rules"),
            new("wallets", "Student Wallets", "Points", new[] { View, Edit, Export }, "Edit = add or take away a student's points"),
            new("products", "Products", "Catalogue", new[] { View, Add, Edit, Delete, Export }, "Edit also approves, rejects and hides; Delete removes products and categories never ordered"),
            new("vendor-approval", "Vendor Approval", "Catalogue", new[] { View, Edit, Delete }, "Edit = approve or reject a shop; Delete = remove an application"),
            new("vendors", "Vendors", "Catalogue", new[] { View, Edit, Delete, Export }, "See full shop details and documents; Edit details, pause or activate"),
            new("verify", "Order Verification", "Orders", new[] { View, Edit, Delete }, "Edit = verify an order; Delete = cancel it and refund the student"),
            new("assign", "Vendor Assignment", "Orders", new[] { View, Edit }, "Edit = give an order to a vendor"),
            new("tracking", "Order Tracking", "Orders", new[] { View, Delete, Export }, "Delete = cancel an order and refund the student"),
            new("invoices", "Invoices", "Payments", new[] { View, Edit, Export }, "Edit = approve or reject vendor invoices"),
            new("payments", "Vendor Payments", "Payments", new[] { View, Edit, Export }, "Edit = record a payment to a vendor"),
            new("admins", "Admins", "Team", new[] { View, Add, Edit, Delete }, "Manage the people who run HEM-Store and their access"),
        };

        public static Module? Find(string key) => Modules.FirstOrDefault(m => m.Key == key);

        public static string Label(string action) => action switch
        {
            View => "view", Add => "add", Edit => "edit", Delete => "delete", Export => "export", _ => action
        };

        /// <summary>Keeps only known modules and the actions each one has; any right also gives "view".</summary>
        public static Dictionary<string, List<string>> Clean(Dictionary<string, List<string>>? given)
        {
            var result = new Dictionary<string, List<string>>();
            if (given == null) return result;
            foreach (var m in Modules)
            {
                if (!given.TryGetValue(m.Key, out var acts) || acts == null) continue;
                var keep = m.Actions.Where(a => acts.Contains(a)).ToList();
                if (keep.Count == 0) continue;
                if (!keep.Contains(View)) keep.Insert(0, View);
                result[m.Key] = keep;
            }
            return result;
        }

        public static Dictionary<string, List<string>> Parse(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new();
            try { return Clean(JsonSerializer.Deserialize<Dictionary<string, List<string>>>(json)); }
            catch (JsonException) { return new(); }
        }

        public static string ToJson(Dictionary<string, List<string>> rights) => JsonSerializer.Serialize(rights);

        public static Dictionary<string, List<string>> Everything() => Modules.ToDictionary(m => m.Key, m => m.Actions.ToList());
    }

    /// <summary>One admin's rights, read from the database.</summary>
    public class AdminAccess
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public bool IsActive { get; init; }
        public bool IsSuper { get; init; }
        public Dictionary<string, List<string>> Rights { get; init; } = new();

        public bool Can(string module, string action) =>
            IsSuper ? Perms.Find(module)?.Actions.Contains(action) == true
                    : Rights.TryGetValue(module, out var a) && a.Contains(action);

        /// <summary>True if any of the modules ("a|b|c") allows the action.</summary>
        public bool CanAny(string modules, string action) =>
            modules.Split('|', StringSplitOptions.RemoveEmptyEntries).Any(m => Can(m, action));

        /// <summary>The rights as the pages use them (full access admins get every action).</summary>
        public Dictionary<string, List<string>> Effective => IsSuper ? Perms.Everything() : Rights;
    }

    public class AdminAccessService
    {
        private readonly Db _db;
        private readonly IMemoryCache _cache;
        public AdminAccessService(Db db, IMemoryCache cache) { _db = db; _cache = cache; }

        private static string Key(int id) => "admin-access:" + id;

        public async Task<AdminAccess?> GetAsync(int id)
        {
            if (id <= 0) return null;
            if (_cache.TryGetValue(Key(id), out AdminAccess? a) && a != null) return a;
            await using var c = await _db.OpenAsync();
            var row = await c.QueryFirstOrDefaultAsync<(int Id, string Name, bool IsActive, bool IsSuper, string? Permissions)>(
                "SELECT id, name, is_active, is_super, permissions::text FROM admins WHERE id = @id", new { id });
            if (row.Id == 0) return null;
            a = new AdminAccess { Id = row.Id, Name = row.Name, IsActive = row.IsActive, IsSuper = row.IsSuper, Rights = Perms.Parse(row.Permissions) };
            _cache.Set(Key(id), a, TimeSpan.FromSeconds(20));
            return a;
        }

        public void Forget(int id) => _cache.Remove(Key(id));
    }

    /// <summary>
    /// Checks the logged-in admin's rights before an admin API call runs.
    /// [AdminPerm] alone only checks that the account is still active;
    /// [AdminPerm("vendors|vendor-approval", Perms.View)] needs that action on at least one of the modules.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
    public class AdminPermAttribute : Attribute, IAsyncAuthorizationFilter
    {
        private readonly string _modules;
        private readonly string _action;
        public AdminPermAttribute(string modules = "", string action = Perms.View) { _modules = modules; _action = action; }

        public async Task OnAuthorizationAsync(AuthorizationFilterContext ctx)
        {
            var user = ctx.HttpContext.User;
            if (user.Identity?.IsAuthenticated != true || Me.Role(user) != Roles.Admin) return;   // the role policy answers this
            var svc = ctx.HttpContext.RequestServices.GetRequiredService<AdminAccessService>();
            var a = await svc.GetAsync(Me.Id(user));
            if (a == null || !a.IsActive)
            {
                ctx.Result = new ObjectResult(new { success = false, message = "Your admin account is switched off. Please contact the HEM team." }) { StatusCode = 401 };
                return;
            }
            ctx.HttpContext.Items[typeof(AdminAccess)] = a;
            if (_modules.Length > 0 && !a.CanAny(_modules, _action))
                ctx.Result = new ObjectResult(new { success = false, message = "You do not have permission to " + Perms.Label(_action) + " this. Ask a full-access admin." }) { StatusCode = 403 };
        }
    }
}
