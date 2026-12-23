using System.Net.WebSockets;
using System.Reflection;
using System.Text.Json;
using System.Text;

namespace Prismatic;

internal static class Client
{
    private static Stream OpenAsset(string name) =>
        Assembly.GetExecutingAssembly().GetManifestResourceStream("client/"+name)
        ?? throw new InvalidDataException(name);

    private static string Asset(string name)
    {
        using var reader=new StreamReader(OpenAsset(name),Encoding.UTF8);
        return reader.ReadToEnd();
    }
    private static string IconData()
    {
        using var image=OpenAsset("ice.png");
        var bytes=new byte[image.Length];
        image.ReadExactly(bytes);
        return "data:image/png;base64,"+Convert.ToBase64String(bytes);
    }
    internal static string Payload(bool remove)
    {
        const string guard = """
            if(location.protocol!=='app:' || location.host!=='-' ||
              !['/index.html','/detached-window.html'].includes(location.pathname) ||
              (new URLSearchParams(location.search).get('initialRoute')||'').startsWith('/avatar-overlay') ||
              ['avatar','extension','pet','skydive'].includes(document.documentElement?.dataset.codexWindowType))
              return 'skip';
            """;
        string body=remove ? "window[Symbol.for('prismatic.desktop')]?.dispose();return 'removed';" :
            "const PANEL_STYLE="+JsonSerializer.Serialize(Asset("panel.css"))+
            ";\nconst ICE_ICON='"+IconData()+"'"+
            ";\nconst BAR_STYLE="+JsonSerializer.Serialize(Asset("bar.css"))+";\n"+
            string.Join("\n",new[]{"data.js","start.js","labels.js","usage.js","panel.js","mount.js"}.Select(Asset));
        return "(()=>{'use strict';\n"+guard+"\n"+body+"\n})()";
    }

    private static readonly HttpClient Local = new(new HttpClientHandler {
        UseProxy=false, AllowAutoRedirect=false, UseCookies=false
    }){ Timeout=TimeSpan.FromSeconds(3), MaxResponseContentBufferSize=1024*1024 };

    private static async Task<JsonDocument> ReadAsync(int port,string route,CancellationToken token)
    {
        var json=await Local.GetByteArrayAsync($"http://127.0.0.1:{port}/json/{route}",token);
        return JsonDocument.Parse(json);
    }
    internal static bool Eligible(JsonElement target)
    {
        if(!target.TryGetProperty("type",out var t) || t.GetString()!="page" ||
           !target.TryGetProperty("url",out var u))return false;
        var path=u.GetString()?.Split('?','#')[0];
        return path is "app://-/index.html" or "app://-/detached-window.html";
    }
    internal static async Task<string> AttachAsync((int Port,string Path) endpoint,bool remove,CancellationToken token)
    {
        var (port,path)=endpoint;
        using var info=await ReadAsync(port,"version",token);
        string prefix=$"ws://127.0.0.1:{port}";
        if(info.RootElement.GetProperty("webSocketDebuggerUrl").GetString()!=prefix+path)
            throw new InvalidDataException("本机连接标识不一致");
        using var list=await ReadAsync(port,"list",token);
        string payload=Payload(remove);
        string state="pending";
        foreach (var item in list.RootElement.EnumerateArray().Where(Eligible))
        {
            var id=item.GetProperty("id").GetString();
            if(string.IsNullOrEmpty(id)||id.Length>128||!id.All(char.IsAsciiHexDigit))continue;
            string url=prefix+"/devtools/page/"+id;
            if(item.GetProperty("webSocketDebuggerUrl").GetString()!=url || !StoreApp.OwnsListener(port))continue;
            var result=await EvaluateAsync(new Uri(url),payload,token);
            if(result is "conflict" or "previous-open")return result;
            if(result is "loaded" or "existing" or "removed") state=result;
        }
        return state;
    }

    // One command; no Runtime.enable, request interception or persistent debugger.
    internal static async Task<string> EvaluateAsync(Uri address,string expression,CancellationToken token)
    {
        using var socket=new ClientWebSocket();
        socket.Options.Proxy=null;
        socket.Options.KeepAliveInterval=Timeout.InfiniteTimeSpan;
        await socket.ConnectAsync(address,token);
        var request=JsonSerializer.SerializeToUtf8Bytes(new {
            id=1, method="Runtime.evaluate", @params=new { expression, returnByValue=true, awaitPromise=true }
        });
        await socket.SendAsync(request.AsMemory(),WebSocketMessageType.Text,true,token);
        var buffer=new byte[8192];
        using var result=new MemoryStream();
        while(true)
        {
            var part=await socket.ReceiveAsync(buffer.AsMemory(),token);
            if(part.MessageType==WebSocketMessageType.Close)throw new IOException("窗口已关闭");
            if(result.Length+part.Count>256*1024)throw new InvalidDataException("响应过长");
            result.Write(buffer,0,part.Count);
            if(!part.EndOfMessage)continue;
            using var json=JsonDocument.Parse(result.ToArray());
            result.SetLength(0);
            var response=json.RootElement;
            if(!response.TryGetProperty("id",out var id) || id.GetInt32()!=1)continue;
            if(!response.TryGetProperty("result",out var reply)||reply.TryGetProperty("exceptionDetails",out _))
                throw new InvalidDataException("当前窗口无法加载定制");
            return reply.GetProperty("result").GetProperty("value").GetString() ?? "pending";
        }
    }
}
