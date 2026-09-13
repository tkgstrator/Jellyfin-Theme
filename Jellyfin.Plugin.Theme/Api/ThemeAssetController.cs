using System;
using System.IO;
using System.Net.Mime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Theme.Api;

/// <summary>
/// Serves the theme's embedded stylesheet and script.
/// </summary>
/// <remarks>
/// The middleware only inserts link and script tags into index.html; the assets
/// themselves are served from here so they stay inside the plugin assembly.
/// Anonymous because the browser fetches them before the user is authenticated.
/// </remarks>
[ApiController]
[AllowAnonymous]
[Route("Theme")]
public class ThemeAssetController : ControllerBase
{
    /// <summary>
    /// Gets one of the theme stylesheets. Only theme.css is linked from the document;
    /// it pulls the other two in with an @import.
    /// </summary>
    /// <param name="name">Stylesheet name, without the extension.</param>
    /// <response code="200">Stylesheet returned.</response>
    /// <response code="404">No stylesheet goes by that name.</response>
    /// <returns>The stylesheet.</returns>
    [HttpGet("{name}.css")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult GetStylesheet(string name) => name switch
    {
        // An allow-list rather than a sanitised path: the parameter reaches a
        // resource lookup, and there is no reason for it to be open-ended.
        "theme" or "theme-video" or "theme-music" => Asset($"{name}.css", "text/css"),
        _ => NotFound(),
    };

    /// <summary>
    /// Gets the theme script.
    /// </summary>
    /// <response code="200">Script returned.</response>
    /// <returns>The script.</returns>
    [HttpGet("theme.js")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult GetScript() => Asset("theme.js", "text/javascript");

    private ActionResult Asset(string name, string contentType)
    {
        // Only theme.css carries the version query; the sheets it imports are asked for
        // by a fixed URL, so without this a plugin update would leave the old ones in
        // the browser cache. The assets are a few kilobytes, so revalidating is cheap.
        Response.Headers.CacheControl = "no-cache";

        var assembly = typeof(Plugin).Assembly;
        var stream = assembly.GetManifestResourceStream($"{typeof(Plugin).Namespace}.Resources.{name}");

        if (stream is null)
        {
            // Only reachable if the resource was dropped from the csproj.
            return NotFound();
        }

        return File(stream, new ContentType(contentType).ToString());
    }
}
