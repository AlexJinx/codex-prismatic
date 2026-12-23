using System.Buffers.Binary;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Prismatic;

// Keep the installation read-only. Windows resolves the package's current
// version from its registered AppUserModelID.
internal static class StoreApp
{
    internal const string Family = "OpenAI.Codex_2p2nqsd0c76g0";
    private const string App = Family + "!App";

    [ComImport, Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IActivation
    {
        [PreserveSig]
        int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string appId,
            [MarshalAs(UnmanagedType.LPWStr)] string arguments, uint flags, out uint pid);
    }

    internal static void Launch()
    {
        var type = Type.GetTypeFromCLSID(new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C"), true)!;
        var api = (IActivation)Activator.CreateInstance(type)!;
        try
        {
            Marshal.ThrowExceptionForHR(api.ActivateApplication(App,
                "--remote-debugging-address=127.0.0.1 --remote-debugging-port=0", 0, out _));
        }
        finally { Marshal.FinalReleaseComObject(api); }
    }

    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    private static extern int GetPackageFamilyName(IntPtr process, ref uint size, StringBuilder name);

    internal static bool IsOfficial(Process app)
    {
        try
        {
            if (app.SessionId != EnvironmentSession || !app.ProcessName.Equals("ChatGPT",StringComparison.OrdinalIgnoreCase))
                return false;
            uint size=256;
            var name=new StringBuilder((int)size);
            return GetPackageFamilyName(app.Handle, ref size, name)==0 && name.ToString()==Family &&
                app.MainModule?.FileName.EndsWith(@"\app\ChatGPT.exe",StringComparison.OrdinalIgnoreCase)==true;
        }
        catch { return false; }
    }

    private static readonly int EnvironmentSession = Process.GetCurrentProcess().SessionId;

    internal static bool Running()
    {
        bool found=false;
        foreach (var app in Process.GetProcessesByName("ChatGPT"))
        {
            using (app) { if (!found) found=IsOfficial(app); }
        }
        return found;
    }

    internal static bool PrismRunning()
    {
        string file=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".codex-prism","daemon.pid");
        if (!File.Exists(file) || !int.TryParse(File.ReadAllText(file).Trim(),out int pid) || pid<=0) return false;
        try
        {
            using var proc=Process.GetProcessById(pid);
            return proc.SessionId==EnvironmentSession && proc.ProcessName.Equals("node",StringComparison.OrdinalIgnoreCase);
        }
        catch (ArgumentException) { return false; }
    }

    // iphlpapi, AF_INET, TCP_TABLE_OWNER_PID_LISTENER. Do not trust a stale
    // port file, a browser of a different user, or a wildcard listener.
    [DllImport("iphlpapi.dll")]
    private static extern uint GetExtendedTcpTable(IntPtr table,ref int length,bool sorted,int family,int kind,uint reserved);
    internal static bool OwnsListener(int port)
    {
        int length=0;
        GetExtendedTcpTable(IntPtr.Zero,ref length,false,2,3,0);
        if (length is <4 or >8388608) return false;
        var memory=Marshal.AllocHGlobal(length);
        try
        {
            if (GetExtendedTcpTable(memory,ref length,false,2,3,0)!=0) return false;
            int count=Marshal.ReadInt32(memory);
            if (count<1 || count>(length-4)/24) return false;
            for(int i=0;i<count;i++)
            {
                var row=memory+4+24*i;
                int boundPort=BinaryPrimitives.ReverseEndianness(unchecked((ushort)Marshal.ReadInt16(row,8)));
                if (port!=boundPort || Marshal.ReadInt32(row,4)!=0x0100007f) continue;
                using var proc=Process.GetProcessById(Marshal.ReadInt32(row,20));
                return IsOfficial(proc);
            }
            return false;
        }
        catch(ArgumentException) { return false; }
        finally { Marshal.FreeHGlobal(memory); }
    }

    internal static IEnumerable<string> PortFiles()
    {
        var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var roaming=Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        const string name=@"Codex\web\Codex\DevToolsActivePort";
        yield return Path.Combine(local,"Packages",Family,"LocalCache","Roaming",name);
        yield return Path.Combine(roaming,name);
    }

    internal static (int Port,string Path)? Endpoint()
    {
        foreach(var file in PortFiles())
        {
            try
            {
                var info=new FileInfo(file);
                if(!info.Exists || info.Length is <10 or >1024 || info.LinkTarget!=null)continue;
                var parts=File.ReadAllLines(file);
                if(parts.Length<2 || !int.TryParse(parts[0],out var port) || port is <1 or >65535)continue;
                const string prefix="/devtools/browser/";
                if(!parts[1].StartsWith(prefix,StringComparison.Ordinal) ||
                    !Guid.TryParseExact(parts[1][prefix.Length..],"D",out _))continue;
                if(OwnsListener(port))return (port,parts[1]);
            }
            catch(IOException){}
        }
        return null;
    }
}
