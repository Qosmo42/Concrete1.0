# CUDA toolkit (Arch package installs to /opt/cuda; /etc/profile.d only
# covers login shells, so make it available to interactive fish too).
if test -d /opt/cuda/bin
    fish_add_path --global --prepend /opt/cuda/bin
    set -gx CUDA_PATH /opt/cuda
    set -gx CUDA_HOME /opt/cuda
end
