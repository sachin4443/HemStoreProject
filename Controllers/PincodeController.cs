using System.Text.Json;
using System.Text.RegularExpressions;
using HemStore.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Caching.Memory;

namespace HemStore.Controllers
{
    /// <summary>
    /// City (district) and state for an Indian PIN code, from India Post (api.postalpincode.in).
    /// Asked through our server so the page works on any address, and kept for 7 days.
    /// The server needs internet access for this; when the lookup fails the person types city and state.
    /// </summary>
    [ApiController]
    public class PincodeController : ControllerBase
    {
        private static readonly Regex Pin = new(@"^[1-9]\d{5}$", RegexOptions.Compiled);
        private readonly IHttpClientFactory _http;
        private readonly IMemoryCache _cache;
        private readonly IConfiguration _config;
        private readonly ILogger<PincodeController> _log;

        public PincodeController(IHttpClientFactory http, IMemoryCache cache, IConfiguration config, ILogger<PincodeController> log)
        {
            _http = http; _cache = cache; _config = config; _log = log;
        }

        public record PinInfo(string Pincode, string City, string State, string[] Areas);

        [HttpGet("api/pincode/{pin}")]
        [EnableRateLimiting("pincode")]
        public async Task<IActionResult> Lookup(string pin)
        {
            if (!Pin.IsMatch(pin ?? "")) throw new StoreException("Please enter a valid 6-digit PIN code.");
            if (_cache.TryGetValue("pin:" + pin, out PinInfo? hit) && hit != null) return Ok(new { success = true, hit.Pincode, hit.City, hit.State, hit.Areas });

            string url = (_config["HemStore:PincodeApi"] ?? "https://api.postalpincode.in/pincode/").TrimEnd('/') + "/" + pin;
            JsonElement root;
            try
            {
                var client = _http.CreateClient("pincode");
                using var res = await client.GetAsync(url);
                res.EnsureSuccessStatusCode();
                root = JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement.Clone();
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
            {
                _log.LogWarning("PIN code lookup for {Pin} failed: {Error}", pin, ex.Message);
                throw new StoreException("City and state could not be found right now. Please type them.", 503);
            }

            var first = root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 0 ? root[0] : default;
            if (first.ValueKind != JsonValueKind.Object || first.GetProperty("Status").GetString() != "Success"
                || !first.TryGetProperty("PostOffice", out var offices) || offices.ValueKind != JsonValueKind.Array || offices.GetArrayLength() == 0)
                throw new StoreException("This PIN code was not found. Please check it.", 404);

            string S(JsonElement e, string k) => e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "").Trim() : "";
            var list = offices.EnumerateArray().ToList();
            // The district most post offices of this PIN belong to is the city.
            string city = list.Select(o => S(o, "District")).Where(x => x.Length > 0).GroupBy(x => x).OrderByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault() ?? "";
            string state = S(list[0], "State");
            var areas = list.Select(o => S(o, "Name")).Where(x => x.Length > 0).Distinct().OrderBy(x => x).ToArray();
            var info = new PinInfo(pin!, city, state, areas);
            _cache.Set("pin:" + pin, info, TimeSpan.FromDays(7));
            return Ok(new { success = true, info.Pincode, info.City, info.State, info.Areas });
        }
    }
}
