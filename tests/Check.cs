using System.Diagnostics;
using System.Net.WebSockets;
using System.Text.Json;
using System.Text;
using Prismatic;
[assembly:System.Runtime.Versioning.SupportedOSPlatform("windows")]

static class Check
{
    static void Test(bool ok,string what)
    {
        if(!ok)throw new Exception("Failed: "+what);
        Console.WriteLine("PASS  "+what);
    }
    static async Task<string> Command(Uri address,string method,object args,CancellationToken ct)
    {
        using var client=new ClientWebSocket();
        client.Options.Proxy=null;
        await client.ConnectAsync(address,ct);
        var request=JsonSerializer.SerializeToUtf8Bytes(new { id=9,method,@params=args });
        await client.SendAsync(request.AsMemory(),WebSocketMessageType.Text,true,ct);
        using var response=new MemoryStream();
        var buffer=new byte[8192];
        while(true)
        {
            var chunk=await client.ReceiveAsync(buffer.AsMemory(),ct);
            if(chunk.MessageType==WebSocketMessageType.Close)throw new EndOfStreamException();
            response.Write(buffer,0,chunk.Count);
            if(chunk.EndOfMessage)break;
        }
        return Encoding.UTF8.GetString(response.ToArray());
    }

    static async Task Main(string[] args)
    {
        foreach(var (kind,urlText,expect) in new[]{
            ("page","app://-/index.html?x=1",true),("page","app://-/detached-window.html",true),
            ("webview","app://-/index.html",false),("page","app://-/other.html",false),
            ("page","https://example.invalid/index.html",false)})
        {
            var entry=JsonSerializer.SerializeToElement(new {type=kind,url=urlText});
            Test(Client.Eligible(entry)==expect,"scope "+kind+" "+urlText);
        }
        var dir=Path.GetFullPath("tests");
        var exe=Path.Join(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"Google\Chrome\Application\chrome.exe");
        if(!File.Exists(exe))exe=Path.Join(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Microsoft\Edge\Application\msedge.exe");
        var profile=Directory.CreateTempSubdirectory("PrismaticQA-");
        var url=new Uri(Path.Join(dir,"fixture.html")).AbsoluteUri;
        using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var ct=deadline.Token;
        var psi=new ProcessStartInfo(exe){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden};
        foreach(var flag in new[]{"--headless=new","--no-first-run","--no-default-browser-check","--disable-background-networking",
            "--window-size=1760,1020","--disable-component-update","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1",
            "--user-data-dir="+profile.FullName,url})psi.ArgumentList.Add(flag);
        using var browser=Process.Start(psi)!;
        try
        {
            using var http=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false});
            string? page=null;
            string? browserUrl=null;
            string file=Path.Join(profile.FullName,"DevToolsActivePort");
            while(page==null)
            {
                await Task.Delay(110,ct);
                if(!File.Exists(file))continue;
                var lines=await File.ReadAllLinesAsync(file,ct);
                if(lines.Length<2)continue;
                var port=int.Parse(lines[0]);
                browserUrl=$"ws://127.0.0.1:{port}"+lines[1];
                using var targets=JsonDocument.Parse(await http.GetStringAsync($"http://127.0.0.1:{port}/json/list",ct));
                foreach(var tab in targets.RootElement.EnumerateArray())
                {
                    if(tab.GetProperty("url").GetString()!=url)continue;
                    Test(!Client.Eligible(tab),"reject non-Codex page");
                    Test(!StoreApp.OwnsListener(port),"reject a Chrome listener");
                    page=tab.GetProperty("webSocketDebuggerUrl").GetString();
                }
            }
            var end=new Uri(page);
            Test(await Client.EvaluateAsync(end,Client.Payload(false),ct)=="skip","runtime guard rejects file URL");
            // Only the isolated test build substitutes a fixture origin.
            var code=Client.Payload(false);
            code="(()=>{'use strict';\n"+code[code.IndexOf("const PANEL_STYLE=",StringComparison.Ordinal)..];
            var test=await File.ReadAllTextAsync(Path.Join(dir,"browser.js"),ct);
            var expr="(async()=>{try{const load=()=>"+code+";\n"+test+
                 "\n}catch(e){return 'FAIL '+String(e.stack||e)}})()";
            var report=await Client.EvaluateAsync(end,expr,ct);
            Console.WriteLine(report);
            if(!report.StartsWith("PASS"))throw new Exception("UI test failed");
            if(args.Contains("--preview"))
            {
                await Client.EvaluateAsync(end,"(()=>{"+code+";window.testBase();return 'ok';})()",ct);
                await Task.Delay(420,ct);
                await Client.EvaluateAsync(end,"(()=>{window.testSample();window[Symbol.for('prismatic.desktop')].show();return 'ok';})()",ct);
                await Task.Delay(250,ct);
                using var image=JsonDocument.Parse(await Command(end,"Page.captureScreenshot",new {format="png"},ct));
                Directory.CreateDirectory(".qa");
                await File.WriteAllBytesAsync(".qa/panel.png",Convert.FromBase64String(image.RootElement.GetProperty("result").GetProperty("data").GetString()!),ct);
            }
            if(browserUrl!=null)try{await Command(new Uri(browserUrl),"Browser.close",new{},ct);}catch{}
        }
        finally
        {
            if(!browser.WaitForExit(1800))browser.Kill(true);
            browser.WaitForExit(2500);
            if(profile.Parent?.FullName.TrimEnd('\\').Equals(Path.GetTempPath().TrimEnd('\\'),StringComparison.OrdinalIgnoreCase)==true &&
               profile.Name.StartsWith("PrismaticQA-") && profile.LinkTarget==null){
                try{profile.Delete(true);}catch(IOException){}
            }
        }
    }
}
