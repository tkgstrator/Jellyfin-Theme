using Jellyfin.Plugin.Theme.Api;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace Jellyfin.Plugin.Theme.Tests;

public class ThemeAssetControllerTests
{
    [Theory]
    [InlineData("theme")]
    [InlineData("theme-video")]
    [InlineData("theme-music")]
    public void GetStylesheet_ServesTheEmbeddedSheets(string name)
    {
        var result = Create().GetStylesheet(name);

        Assert.IsType<FileStreamResult>(result);
    }

    /// <summary>
    /// The route parameter reaches a resource lookup, so the allow-list is the thing
    /// standing between a request and the rest of the assembly's resources.
    /// </summary>
    /// <param name="name">A name that is not one of the theme's stylesheets.</param>
    [Theory]
    [InlineData("configPage")]
    [InlineData("theme.js")]
    [InlineData("../Configuration/configPage.html")]
    [InlineData("")]
    public void GetStylesheet_RefusesAnythingElse(string name)
    {
        var result = Create().GetStylesheet(name);

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public void GetStylesheet_AsksTheBrowserToRevalidate()
    {
        var controller = Create();

        controller.GetStylesheet("theme");

        // theme.css is fetched with a version query, but the sheets it imports are not,
        // so a plugin update would otherwise leave stale copies in the browser cache.
        Assert.Equal("no-cache", controller.Response.Headers.CacheControl);
    }

    private static ThemeAssetController Create() => new()
    {
        ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
    };
}
