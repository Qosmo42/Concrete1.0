using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
namespace Logbook;

// 只读，共享写入和改名；不要阻挡游戏轮转日志。
internal sealed class LogReader(string path)
{
    [StructLayout(LayoutKind.Sequential)]
    struct FileInfoNative
    {
        public uint attributes, createdLow, createdHigh, accessedLow, accessedHigh, writtenLow, writtenHigh;
        public uint volume, sizeHigh, sizeLow, links, indexHigh, indexLow;
    }
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInfoNative info);
    long offset;
    (uint, uint, uint, uint, uint) identity;
    (uint, uint) modified;
    byte[] tail = [];
    public bool Started { get; private set; }
    public record Chunk(bool reset, bool more, string data, long size);
    public Chunk? Read()
    {
        using var source = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1);
        if (!GetFileInformationByHandle(source.SafeFileHandle, out var info)) throw new System.ComponentModel.Win32Exception();
        var key = (info.volume, info.indexHigh, info.indexLow, info.createdLow, info.createdHigh);
        var write = (info.writtenHigh, info.writtenLow);
        var length = source.Length;
        bool reset = !Started || key != identity || length < offset || (length == offset && modified != write);
        if (!reset && length == offset) return null;
        // 同一文件被截断并在两次轮询之间重新写长了：只检查上次末尾的短锚点。
        if (!reset && tail.Length > 0)
        {
            source.Position = offset - tail.Length;
            Span<byte> check = stackalloc byte[tail.Length];
            reset = source.Read(check) != tail.Length || !check.SequenceEqual(tail);
        }
        var start = reset ? 0 : offset;
        var block = new byte[Math.Min(length - start, 1024 * 1024)];
        source.Position = start;
        source.ReadExactly(block);
        offset = start + block.Length;
        tail = block.AsSpan(Math.Max(0, block.Length - 96)).ToArray();
        identity = key;
        modified = write;
        Started = true;
        return new Chunk(reset, offset < length, Convert.ToBase64String(block), length);
    }
}
