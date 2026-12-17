// Serveur local du site + bot d'actualités.
// Compilé à la volée par serveur.ps1 (compilateur .NET de Windows : syntaxe C# 5 uniquement).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Xml.Linq;

public class Article
{
    public string title { get; set; }
    public string link { get; set; }
    public string date { get; set; }
    public string desc { get; set; }
    public string image { get; set; }
    public string source { get; set; }
}

public class SquadPhoto
{
    public int number { get; set; }
    public string name { get; set; }
    public string photo { get; set; }
    public bool first { get; set; }   // équipe première (sinon Barça Atlètic)
}

public class GzipClient : WebClient
{
    protected override WebRequest GetWebRequest(Uri address)
    {
        var r = base.GetWebRequest(address);
        r.Timeout = 25000;
        var h = r as HttpWebRequest;
        if (h != null)
        {
            h.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            h.UserAgent = "SiteFCB/1.0 (personal project)";
        }
        return r;
    }
}

public static class FcbServer
{
    const int RefreshMinutes = 15;
    const int MaxArticles = 400;
    const int MaxAgeDays = 45;

    static string root, data;
    static readonly object gate = new object();
    static List<Article> articles = new List<Article>();
    static Dictionary<string, string> players = new Dictionary<string, string>();   // identifiant ESPN -> nom
    static string squadJson = "[]";
    static DateTime squadTime = DateTime.MinValue;
    static DateTime lastRun = DateTime.MinValue;
    static readonly Dictionary<string, KeyValuePair<DateTime, List<Article>>> playerCache =
        new Dictionary<string, KeyValuePair<DateTime, List<Article>>>();

    static JavaScriptSerializer Json()
    {
        return new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    }

    static string Download(string url)
    {
        using (var w = new GzipClient { Encoding = Encoding.UTF8 }) return w.DownloadString(url);
    }

    static void Log(string s)
    {
        Console.WriteLine("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + s);
    }

    // ------------------------------------------------------------------ démarrage

    public static void Run(string baseDir, int port)
    {
        root = Path.GetFullPath(Path.Combine(baseDir, "public")) + Path.DirectorySeparatorChar;
        data = Path.Combine(baseDir, "data");
        Directory.CreateDirectory(data);
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        ServicePointManager.DefaultConnectionLimit = 16;
        LoadDisk();

        var listener = new HttpListener();
        listener.Prefixes.Add("http://localhost:" + port + "/");
        listener.Start();
        Log("Site pret : http://localhost:" + port + "/   (fermer cette fenetre pour l'arreter)");

        var bot = new Thread(BotLoop) { IsBackground = true };
        bot.Start();

        while (true)
        {
            var ctx = listener.GetContext();
            ThreadPool.QueueUserWorkItem(delegate { Handle(ctx); });
        }
    }

    static void LoadDisk()
    {
        try
        {
            var f = Path.Combine(data, "news.json");
            // Pas de re-filtrage ici : les noms des joueurs ne sont pas encore chargés.
            if (File.Exists(f)) articles = Json().Deserialize<List<Article>>(File.ReadAllText(f)) ?? articles;
            f = Path.Combine(data, "squad.json");
            if (File.Exists(f)) squadJson = File.ReadAllText(f);
        }
        catch (Exception e) { Log("Cache illisible, ignore : " + e.Message); }
    }

    // ------------------------------------------------------------------ bot

    static void BotLoop()
    {
        while (true)
        {
            try { RefreshSquad(); } catch (Exception e) { Log("Effectif : " + e.Message); }
            try { RefreshNames(); } catch (Exception e) { Log("Noms des joueurs : " + e.Message); }
            try { RefreshNews(); } catch (Exception e) { Log("Actualites : " + e.Message); }
            Thread.Sleep(TimeSpan.FromMinutes(RefreshMinutes));
        }
    }

    // Photos officielles : page de l'équipe première sur fcbarcelona.com.
    static void RefreshSquad()
    {
        if (DateTime.Now - squadTime < TimeSpan.FromHours(12)) return;
        var list = ReadSquadPage("https://www.fcbarcelona.com/en/football/first-team/players", true);
        if (list.Count == 0) throw new Exception("aucune photo trouvee sur le site officiel");
        // Les jeunes appelés avec les pros ont leur portrait sur la page du Barça Atlètic.
        try { list.AddRange(ReadSquadPage("https://www.fcbarcelona.com/en/football/barca-atletic/players", false)); }
        catch (Exception e) { Log("Barca Atletic : " + e.Message); }
        lock (gate) { squadJson = Json().Serialize(list); squadTime = DateTime.Now; }
        File.WriteAllText(Path.Combine(data, "squad.json"), squadJson);
        Log("Photos officielles : " + list.Count + " joueurs");
    }

    static List<SquadPhoto> ReadSquadPage(string url, bool first)
    {
        var list = new List<SquadPhoto>();
        foreach (var block in Regex.Split(Download(url), "<li\\s+class=\"team-list__person-container").Skip(1))
        {
            var num = Regex.Match(block, "team-person__number[^>]*>\\s*(\\d+)");
            var img = Regex.Match(block, "data-img-src=\"(https://www\\.fcbarcelona\\.com/photo-resources/[^\"?]+)");
            if (!num.Success || !img.Success) continue;
            list.Add(new SquadPhoto
            {
                number = int.Parse(num.Groups[1].Value),
                name = Clean(Regex.Match(block, "team-person__first-name[^>]*>([^<]*)").Groups[1].Value + " " +
                             Regex.Match(block, "team-person__last-name[^>]*>([^<]*)").Groups[1].Value),
                photo = WebUtility.HtmlDecode(img.Groups[1].Value),
                first = first
            });
        }
        return list;
    }

    static void RefreshNames()
    {
        var o = Json().DeserializeObject(Download(
            "https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/teams/83/roster")) as Dictionary<string, object>;
        var found = ((object[])o["athletes"]).Cast<Dictionary<string, object>>()
            .ToDictionary(a => Convert.ToString(a["id"]), a => (string)a["displayName"]);
        if (found.Count > 0) lock (gate) players = found;
    }

    static readonly string[,] Feeds = {
        { "Foot Mercato", "https://www.footmercato.net/flux-rss" },
        { "RMC Sport", "https://rmcsport.bfmtv.com/rss/football/" },
        { "L'Équipe", "https://dwh.lequipe.fr/api/edito/rss?path=/Football/" }
    };

    static void RefreshNews()
    {
        var found = new List<Article>();
        for (int i = 0; i < Feeds.GetLength(0); i++)
        {
            try { found.AddRange(ReadRss(Download(Feeds[i, 1]), Feeds[i, 0]).Where(IsBarca)); }
            catch (Exception e) { Log(Feeds[i, 0] + " : " + e.Message); }
        }
        try { found.AddRange(ReadClubSite()); } catch (Exception e) { Log("FC Barcelona : " + e.Message); }
        try { found.AddRange(Google("\"FC Barcelone\" OR \"Barça\" football").Where(IsBarca)); }
        catch (Exception e) { Log("Google Actualites : " + e.Message); }

        int added = 0, total;
        lock (gate)
        {
            var links = new HashSet<string>(articles.Select(a => a.link));
            var titles = new HashSet<string>(articles.Select(a => Key(a.title)));
            foreach (var a in found)
            {
                if (!links.Add(a.link) || !titles.Add(Key(a.title))) continue;
                articles.Add(a);
                added++;
            }
            var limit = DateTime.UtcNow.AddDays(-MaxAgeDays).ToString("o");
            articles = articles.Where(a => string.CompareOrdinal(a.date, limit) > 0)
                .OrderByDescending(a => a.date, StringComparer.Ordinal).Take(MaxArticles).ToList();
            total = articles.Count;
            lastRun = DateTime.UtcNow;
            File.WriteAllText(Path.Combine(data, "news.json"), Json().Serialize(articles));
        }
        Log("Actualites : " + added + " nouvelles, " + total + " en memoire");
    }

    static List<Article> Google(string query)
    {
        var url = "https://news.google.com/rss/search?hl=fr&gl=FR&ceid=FR:fr&q=" + Uri.EscapeDataString(query + " when:30d");
        var list = ReadRss(Download(url), "Google Actualités");
        foreach (var a in list) a.desc = "";   // Google ne fournit qu'une liste de liens
        // Écarte le site du club (déjà lu directement), les sources non latines et les fiches de profil.
        return list.Where(a => a.source.IndexOf("Barcelon", StringComparison.OrdinalIgnoreCase) < 0 &&
            Regex.IsMatch(a.source, "[A-Za-z]") && a.title.IndexOf("Profil et Actu", StringComparison.OrdinalIgnoreCase) < 0).ToList();
    }

    static List<Article> ReadRss(string xml, string defaultSource)
    {
        var res = new List<Article>();
        foreach (var it in XDocument.Parse(xml.TrimStart('﻿', ' ', '\r', '\n')).Descendants("item"))
        {
            var title = Clean((string)it.Element("title"));
            var link = ((string)it.Element("link") ?? "").Trim();
            DateTimeOffset d;
            if (title == "" || !link.StartsWith("http") ||
                !DateTimeOffset.TryParse(((string)it.Element("pubDate") ?? "").Trim(), CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal, out d)) continue;

            var source = defaultSource;
            var src = it.Element("source");
            if (src != null && src.Value != "")
            {
                source = src.Value.Trim();
                if (title.EndsWith(" - " + source)) title = title.Substring(0, title.Length - source.Length - 3);
            }
            var img = it.Elements().Where(e => e.Name.LocalName == "enclosure" || e.Name.LocalName == "content")
                .Select(e => (string)e.Attribute("url")).FirstOrDefault(u => u != null && u.StartsWith("http"));

            res.Add(new Article
            {
                title = title, link = link, date = Iso(d.UtcDateTime), source = source, image = img ?? "",
                desc = Shorten(Clean((string)it.Element("description")))
            });
        }
        return res;
    }

    // Actualités de l'équipe première sur le site officiel (version française).
    static List<Article> ReadClubSite()
    {
        const string host = "https://www.fcbarcelona.fr";
        var html = Download(host + "/fr/football/equipe-premiere/actualites");
        var res = new List<Article>();
        foreach (Match m in Regex.Matches(html, "<a\\s+href=\"(/fr/football/equipe-premiere/actualites/\\d+[^\"]*)\"(.*?)</a>", RegexOptions.Singleline))
        {
            var b = m.Groups[2].Value;
            var title = Clean(Regex.Match(b, "thumbnail__title\">(.*?)</div>", RegexOptions.Singleline).Groups[1].Value);
            var time = Regex.Match(b, "Date de publication</span>\\s*([^<]+?)\\s*</time>").Groups[1].Value;
            DateTime d;
            if (title == "" || !ParseFrenchDate(time, out d)) continue;
            var img = Regex.Match(b, "data-img-src=\"(https://[^\"?]+)").Groups[1].Value;
            res.Add(new Article
            {
                title = title, link = host + m.Groups[1].Value, date = Iso(d), source = "FC Barcelona",
                image = img == "" ? "" : img + "?width=640&height=400",
                desc = Shorten(Clean(Regex.Match(b, "thumbnail__desc\">(.*?)</div>", RegexOptions.Singleline).Groups[1].Value))
            });
        }
        return res;
    }

    static bool ParseFrenchDate(string s, out DateTime d)
    {
        d = DateTime.MinValue;
        var m = Regex.Match(s, "(\\d{1,2})\\s+(\\p{L}+)\\.?\\s+(\\d{2,4})");
        if (!m.Success) return false;
        var months = new[] { "janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc" };
        int month = Array.FindIndex(months, x => m.Groups[2].Value.ToLowerInvariant().StartsWith(x)) + 1;
        if (month == 0) return false;
        int year = int.Parse(m.Groups[3].Value);
        if (year < 100) year += 2000;
        // Le site ne donne que le jour : midi, sans jamais dépasser l'heure actuelle.
        d = new DateTime(year, month, int.Parse(m.Groups[1].Value), 12, 0, 0, DateTimeKind.Utc);
        if (d > DateTime.UtcNow) d = DateTime.UtcNow;
        return true;
    }

    static readonly Regex Other = new Regex(
        "basket|handball|hockey|volley|futsal|euroligue|euroleague|rugby|tennis|Barcelona SC|Guayaquil|paris sportif|pronostic|cotes? |match terminé|quelle chaîne|chaîne TV|streaming|\\(F\\)",
        RegexOptions.IgnoreCase);
    static readonly Regex Club = new Regex("\\bbar[cç]a\\b|\\bFC Barcelon|\\bbarcelon[ea]\\b|\\bblaugrana|\\bbarcelonais", RegexOptions.IgnoreCase);

    static readonly Regex Rivals = new Regex(
        "\\bPSG\\b|Real Madrid|Atl[ée]tico|\\bMilan\\b|\\bBayern\\b|\\bLiverpool\\b|\\bChelsea\\b|\\bArsenal\\b|Manchester|\\bJuventus\\b|\\bOM\\b|\\bOL\\b",
        RegexOptions.IgnoreCase);

    static bool IsBarca(Article a)
    {
        // Le titre doit parler du Barça ou d'un de ses joueurs : une simple mention dans
        // le résumé laisse passer des articles sur d'autres clubs.
        if (a.title.Length < 20 || Other.IsMatch(a.title + " " + a.desc)) return false;
        // Barça cité au milieu d'une liste de clubs, sans que l'article en parle.
        if (Rivals.Matches(a.title).Count >= 2 && !Club.IsMatch(a.desc)) return false;
        if (Club.IsMatch(a.title) || Names().Any(n => Mentions(a.title, n))) return true;
        return Club.IsMatch(a.desc) && Names().Any(n => MentionsSurname(a.title, n));
    }

    // Nom de famille seul (« Yamal », « Cubarsi »), accepté uniquement en complément d'une mention du club.
    static bool MentionsSurname(string text, string name)
    {
        var last = name.Split(' ').Last();
        return last.Length >= 4 && Mentions(text, last);
    }

    static List<string> Names() { lock (gate) return players.Values.ToList(); }

    static bool Mentions(string text, string name)
    {
        return Regex.IsMatch(Plain(text), "\\b" + Regex.Escape(Plain(name)) + "\\b", RegexOptions.IgnoreCase);
    }

    static string Plain(string s)
    {
        var sb = new StringBuilder();
        foreach (var c in (s ?? "").Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        return sb.ToString();
    }

    static string Key(string s) { return Regex.Replace(Plain(s).ToLowerInvariant(), "[^a-z0-9]", ""); }
    static string Iso(DateTime d) { return d.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture); }

    static string Clean(string s)
    {
        s = WebUtility.HtmlDecode(Regex.Replace(s ?? "", "<[^>]+>", " "));
        return Regex.Replace(s, "\\s+", " ").Trim();
    }

    static string Shorten(string s)
    {
        s = Regex.Replace(s, "\\s*\\(…\\)\\s*$", "…");
        if (s.Length <= 200) return s;
        int cut = s.LastIndexOf(' ', 195);
        return s.Substring(0, cut > 0 ? cut : 195) + "…";
    }

    // Actualités d'un joueur : articles déjà collectés + recherche ciblée (gardée 30 min).
    static List<Article> PlayerNews(string name)
    {
        lock (gate)
        {
            KeyValuePair<DateTime, List<Article>> hit;
            if (playerCache.TryGetValue(name, out hit) && DateTime.Now - hit.Key < TimeSpan.FromMinutes(30)) return hit.Value;
        }
        List<Article> stored, more = new List<Article>();
        lock (gate) stored = articles.ToList();
        stored = stored.Where(a => Mentions(a.title + " " + a.desc, name)).ToList();
        bool ok = true;
        try
        {
            more = Google("\"" + name + "\" Barça").Where(a => !Other.IsMatch(a.title) && Mentions(a.title, name)).ToList();
        }
        catch (Exception e) { ok = false; Log("Actualites " + name + " : " + e.Message); }
        var seen = new HashSet<string>();
        var res = stored.Concat(more).Where(a => seen.Add(Key(a.title)))
            .OrderByDescending(a => a.date, StringComparer.Ordinal).Take(12).ToList();
        if (ok) lock (gate) playerCache[name] = new KeyValuePair<DateTime, List<Article>>(DateTime.Now, res);
        return res;
    }

    static string NewsJson()
    {
        lock (gate) return Json().Serialize(new { updated = lastRun == DateTime.MinValue ? null : Iso(lastRun), articles = articles });
    }

    static string PlayerJson(string name)
    {
        return Json().Serialize(new { articles = name == null ? new List<Article>() : PlayerNews(name) });
    }

    // ------------------------------------------------------------------ version en ligne

    // Écrit le site complet (pages + données du bot) dans un dossier, pour un hébergement statique.
    // previous : adresse du site déjà en ligne, pour garder les articles des passages précédents.
    public static void Export(string baseDir, string outDir, string previous)
    {
        data = Path.Combine(outDir, "api");
        Directory.CreateDirectory(Path.Combine(data, "joueur"));
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        ServicePointManager.DefaultConnectionLimit = 16;
        if (!string.IsNullOrEmpty(previous))
        {
            try
            {
                var old = Json().Deserialize<Dictionary<string, object>>(Download(previous.TrimEnd('/') + "/api/news.json"));
                articles = Json().ConvertToType<List<Article>>(old["articles"]);
                Log("Articles repris du site en ligne : " + articles.Count);
            }
            catch (Exception e) { Log("Pas d'articles precedents : " + e.Message); }
        }
        RefreshSquad();
        RefreshNames();
        RefreshNews();
        if (articles.Count == 0) throw new Exception("aucun article : publication annulee");

        File.WriteAllText(Path.Combine(data, "squad.json"), squadJson);
        File.WriteAllText(Path.Combine(data, "news.json"), NewsJson());
        foreach (var p in players)
        {
            File.WriteAllText(Path.Combine(data, "joueur", p.Key + ".json"), PlayerJson(p.Value));
            Thread.Sleep(400);   // ménage Google Actualités
        }
        Log("Site exporte dans " + outDir);
    }

    // ------------------------------------------------------------------ HTTP

    static void Handle(HttpListenerContext ctx)
    {
        try
        {
            var path = Uri.UnescapeDataString(ctx.Request.Url.AbsolutePath);
            if (ctx.Request.HttpMethod != "GET" && ctx.Request.HttpMethod != "HEAD") { Send(ctx, 405, "text/plain", "405"); return; }

            var player = Regex.Match(path, "^/api/joueur/(\\d+)\\.json$");
            if (path == "/api/news.json") SendJson(ctx, NewsJson());
            else if (path == "/api/squad.json") { string s; lock (gate) s = squadJson; SendJson(ctx, s); }
            else if (player.Success)
            {
                string name;
                lock (gate) players.TryGetValue(player.Groups[1].Value, out name);
                SendJson(ctx, PlayerJson(name));
            }
            else ServeFile(ctx, path);
        }
        catch (Exception e)
        {
            Log("Requete : " + e.Message);
            try { Send(ctx, 500, "text/plain", "Erreur du serveur"); } catch { }
        }
    }

    static readonly Dictionary<string, string> Mime = new Dictionary<string, string> {
        { ".html", "text/html; charset=utf-8" }, { ".css", "text/css; charset=utf-8" },
        { ".js", "text/javascript; charset=utf-8" }, { ".svg", "image/svg+xml" }, { ".json", "application/json; charset=utf-8" },
        { ".png", "image/png" }, { ".jpg", "image/jpeg" }, { ".ico", "image/x-icon" }
    };

    static void ServeFile(HttpListenerContext ctx, string path)
    {
        if (path == "/") path = "/index.html";
        string full, mime;
        try { full = Path.GetFullPath(Path.Combine(root, path.TrimStart('/'))); }
        catch (Exception) { Send(ctx, 404, "text/plain", "404"); return; }
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !File.Exists(full) ||
            !Mime.TryGetValue(Path.GetExtension(full).ToLowerInvariant(), out mime))
        {
            Send(ctx, 404, "text/plain", "404");
            return;
        }
        SendBytes(ctx, 200, mime, File.ReadAllBytes(full));
    }

    static void SendJson(HttpListenerContext ctx, string s) { Send(ctx, 200, "application/json; charset=utf-8", s); }
    static void Send(HttpListenerContext ctx, int code, string mime, string s) { SendBytes(ctx, code, mime, Encoding.UTF8.GetBytes(s)); }

    static void SendBytes(HttpListenerContext ctx, int code, string mime, byte[] b)
    {
        var r = ctx.Response;
        r.StatusCode = code;
        r.ContentType = mime;
        r.Headers["Cache-Control"] = "no-cache";
        r.Headers["X-Content-Type-Options"] = "nosniff";
        r.ContentLength64 = b.Length;
        if (ctx.Request.HttpMethod != "HEAD") r.OutputStream.Write(b, 0, b.Length);
        r.Close();
    }
}
