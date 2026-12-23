using System.Runtime.InteropServices;

[assembly:System.Runtime.Versioning.SupportedOSPlatform("windows")]
namespace Prismatic;

internal static class Program
{
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern int MessageBox(IntPtr window,string text,string title,uint style);

    [STAThread]
    static int Main(string[] args)
    {
        bool check=args is ["--check"];
        bool remove=args is ["--unload"];
        bool silent=check || args is ["--verify"];
        int Warn(string reason, int code)
        {
            if(silent)Console.Error.WriteLine(reason);
            else MessageBox(IntPtr.Zero,reason,"Prismatic",0x40);
            return code;
        }
        try
        {
            if(check)
            {
                var summary=new { codex=StoreApp.Running(), prism=StoreApp.PrismRunning(),
                    ready=StoreApp.Endpoint()!=null, clientBytes=Client.Payload(false).Length };
                Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(summary));
                return 0;
            }
            if(args is ["--verify"])
            {
                if(Client.Payload(false).Length<2000 || Client.Payload(true).Length>1200)
                    throw new InvalidDataException();
                return 0;
            }
            if(args.Length>0 && !remove)return Warn("无法识别的操作。",2);
            using var gate=new Mutex(true,@"Local\Prismatic.Settings.Launch",out bool first);
            if(!first)return 0;
            if(!remove && StoreApp.PrismRunning())
                return Warn("检测到旧 Prism 后台。请先停止旧版，避免同时加载两套定制。",3);
            bool running=StoreApp.Running();
            if(!running && remove)return 0;
            if(running && StoreApp.Endpoint()==null)
            {
                if(remove)return 0;
                return Warn("当前 Codex 是普通启动。请先保存工作，从系统托盘完全退出 Codex，再点任务栏上的 Prismatic 冰晶图标。不会自动关闭窗口。",4);
            }
            if(!remove)StoreApp.Launch();
            using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(35));
            var status=WaitForWindowAsync(remove,deadline.Token).GetAwaiter().GetResult();
            if(status=="conflict")return Warn("此窗口已经加载了旧版 Prism。请完整退出后重新打开。",5);
            if(status=="previous-open")return Warn("旧版定制面板仍在使用。请先保存改动并关闭面板，再打开 Prismatic。",8);
            return 0;
        }
        catch(OperationCanceledException){return Warn("35 秒内未找到可用的官方窗口。Codex 可以继续使用。请完整退出后重试。",6);}
        catch(Exception e){return Warn($"未能连接到 Codex。请确认已安装微软商店版 Codex。未修改官方文件。\n{e.GetType().Name}  0x{e.HResult:X8}",7);}
    }
    private static async Task<string> WaitForWindowAsync(bool remove,CancellationToken token)
    {
        while(true)
        {
            token.ThrowIfCancellationRequested();
            if(StoreApp.Endpoint() is {} endpoint)
            {
                try
                {
                    string result=await Client.AttachAsync(endpoint,remove,token);
                    if(result!="pending")return result;
                }
                catch(HttpRequestException) when(!token.IsCancellationRequested) { }
                catch(System.Net.WebSockets.WebSocketException) when(!token.IsCancellationRequested) { }
            }
            await Task.Delay(350,token);
        }
    }
}
